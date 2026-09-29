import io
import json
from pathlib import Path

import httpx
import pytest

from backend import main
from backend.extraction import ExtractionError, content_for, extract
from backend.matching import check

SAMPLES = Path(__file__).resolve().parents[2] / "samples"


def load(client):
    assert client.post("/demo").status_code == 200
    return {i["fields"]["invoice_number"]: i for i in client.get("/invoices").json()["invoices"]}


def decision(row, **kwargs):
    return {
        "action": "approve",
        "reviewer": "Test reviewer",
        "note": "",
        "version": row["version"],
        "fields": row["fields"],
        **kwargs,
    }


def test_demo_checks_and_approval_export(client):
    rows = load(client)
    clean = rows["DEMO-101"]
    assert clean["flags"] == []
    assert "Ledger mismatch: total" in rows["DEMO-102"]["flags"]
    assert any("Missing fields" in f for f in rows["DEMO-103"]["flags"])
    assert any("No ledger" in f for f in rows["DEMO-104"]["flags"])
    assert "DEMO-101" not in client.get("/export").text
    result = client.post(f"/invoices/{clean['id']}/review", json=decision(clean))
    assert result.status_code == 200, result.text
    assert result.json()["status"] == "approved"
    assert "DEMO-101" in client.get("/export").text
    assert "DEMO-102" not in client.get("/export").text
    audit = client.get(f"/invoices/{clean['id']}/audit").json()
    assert audit[0]["reviewer"] == "Test reviewer"
    assert audit[0]["details"]["flags_at_review"] == []
    assert client.post(f"/invoices/{clean['id']}/review", json=decision(clean)).status_code == 409


def test_flags_need_reason_and_missing_fields_block_approval(client):
    rows = load(client)
    mismatch = rows["DEMO-102"]
    assert (
        client.post(f"/invoices/{mismatch['id']}/review", json=decision(mismatch)).status_code
        == 422
    )
    assert (
        client.post(
            f"/invoices/{mismatch['id']}/review",
            json=decision(mismatch, note="Confirmed invoice; ledger entry needs correction."),
        ).status_code
        == 200
    )
    missing = rows["DEMO-103"]
    assert (
        client.post(
            f"/invoices/{missing['id']}/review",
            json=decision(missing, note="There is a missing supplier GSTIN."),
        ).status_code
        == 422
    )
    assert (
        client.post(
            f"/invoices/{missing['id']}/review",
            json=decision(
                missing,
                action="reject",
                note="Request a legible invoice from the supplier.",
            ),
        ).status_code
        == 200
    )


def test_auth_and_demo_repeat(client):
    assert client.get("/invoices", headers={"Authorization": ""}).status_code == 401
    load(client)
    assert client.post("/demo").status_code == 409


def test_invalid_ledger_keeps_existing_rows(client):
    load(client)
    response = client.post(
        "/ledger", files={"file": ("bad.csv", b"wrong,headers\na,b", "text/csv")}
    )
    assert response.status_code == 422
    assert client.get("/invoices").json()["ledger_count"] == 2
    response = client.post(
        "/ledger",
        files={"file": ("ledger.csv", (SAMPLES / "ledger.csv").read_bytes(), "text/csv")},
    )
    assert response.status_code == 200
    assert response.json()["imported"] == 2


def test_currency_guard_and_stale_review(client):
    clean = load(client)["DEMO-101"]
    assert (
        client.post(f"/invoices/{clean['id']}/review", json=decision(clean, version=0)).status_code
        == 409
    )
    clean["fields"]["currency"] = "USD"
    assert (
        client.post(
            f"/invoices/{clean['id']}/review",
            json=decision(clean, note="Foreign currency invoice for review."),
        ).status_code
        == 422
    )


def test_duplicate_file_and_duplicate_business_key(client, monkeypatch):
    fields = load(client)["DEMO-101"]["fields"]
    monkeypatch.setattr(main, "extract", lambda raw, mime: fields)
    raw = b"%PDF-fake-document-for-mocked-extraction"
    response = client.post("/invoices", files={"file": ("invoice.pdf", raw, "application/pdf")})
    assert response.status_code == 200
    assert any("Duplicate" in f for f in response.json()["flags"])
    assert (
        client.post(
            "/invoices", files={"file": ("invoice.pdf", raw, "application/pdf")}
        ).status_code
        == 409
    )
    assert client.get(f"/invoices/{response.json()['id']}/source").content == raw


def test_formula_export_is_escaped(client):
    clean = load(client)["DEMO-101"]
    clean["fields"]["supplier_name"] = '=HYPERLINK("bad")'
    assert client.post(f"/invoices/{clean['id']}/review", json=decision(clean)).status_code == 200
    assert "'=HYPERLINK" in client.get("/export").text


def test_decimal_arithmetic_and_ambiguous_matches():
    fields = json.loads((SAMPLES / "invoices.json").read_text())[0]
    assert check(fields, [fields]) == []
    assert any("Multiple ledger" in flag for flag in check(fields, [fields, fields]))
    fields["total"] = "100.00"
    assert any("do not add up" in flag for flag in check(fields, []))


def test_extraction_key_and_paid_model_guards(monkeypatch):
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    with pytest.raises(ExtractionError, match="Set OPENROUTER_API_KEY"):
        extract(b"", "image/png")
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setenv("OPENROUTER_MODEL", "paid/model")
    with pytest.raises(ExtractionError, match="Only openrouter/free"):
        extract(b"", "image/png")


def test_openrouter_request_and_schema_failure(monkeypatch):
    from PIL import Image

    image = io.BytesIO()
    Image.new("RGB", (10, 10)).save(image, format="PNG")
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setenv("OPENROUTER_MODEL", "openrouter/free")
    monkeypatch.delenv("LANGFUSE_PUBLIC_KEY", raising=False)
    fields = json.loads((SAMPLES / "invoices.json").read_text())[0]

    def respond(url, **kwargs):
        assert kwargs["json"]["provider"]["max_price"] == {"prompt": 0, "completion": 0}
        assert kwargs["json"]["response_format"]["type"] == "json_schema"
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "finish_reason": "stop",
                        "message": {"content": json.dumps(fields)},
                    }
                ]
            },
        )

    monkeypatch.setattr(httpx, "post", respond)
    assert extract(image.getvalue(), "image/png")["invoice_number"] == "DEMO-101"
    fields["total"] = "not money"
    with pytest.raises(ExtractionError, match="invalid invoice"):
        extract(image.getvalue(), "image/png")
    monkeypatch.setattr(httpx, "post", lambda *a, **k: httpx.Response(429))
    with pytest.raises(ExtractionError, match="quota"):
        extract(image.getvalue(), "image/png")


def test_unreadable_sources_rejected():
    with pytest.raises(ExtractionError):
        content_for(b"not a pdf", "application/pdf")
    with pytest.raises(ExtractionError):
        content_for(b"not an image", "image/png")


def test_free_fallback_uses_compatible_schema(monkeypatch):
    from PIL import Image

    image = io.BytesIO()
    Image.new("RGB", (10, 10)).save(image, format="PNG")
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setenv("OPENROUTER_MODEL", "qwen/test:free")
    monkeypatch.setenv("OPENROUTER_FALLBACK_MODEL", "openrouter/free")
    monkeypatch.delenv("LANGFUSE_PUBLIC_KEY", raising=False)
    fields = json.loads((SAMPLES / "invoices.json").read_text())[0]
    calls = []

    def respond(url, **kwargs):
        payload = kwargs["json"]
        calls.append(payload["model"])
        assert payload["response_format"]["json_schema"]["schema"]["properties"]["total"] == {
            "type": ["string", "null"]
        }
        if len(calls) == 1:
            return httpx.Response(429)
        return httpx.Response(
            200,
            json={
                "choices": [{"finish_reason": "stop", "message": {"content": json.dumps(fields)}}]
            },
        )

    monkeypatch.setattr(httpx, "post", respond)
    assert extract(image.getvalue(), "image/png")["total"] == "11800.00"
    assert calls == ["qwen/test:free", "openrouter/free"]


def test_paid_fallback_is_never_called(monkeypatch):
    from PIL import Image

    image = io.BytesIO()
    Image.new("RGB", (10, 10)).save(image, format="PNG")
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setenv("OPENROUTER_MODEL", "qwen/test:free")
    monkeypatch.setenv("OPENROUTER_FALLBACK_MODEL", "paid/model")
    monkeypatch.delenv("LANGFUSE_PUBLIC_KEY", raising=False)
    calls = []

    def limited(*args, **kwargs):
        calls.append(kwargs["json"]["model"])
        return httpx.Response(429)

    monkeypatch.setattr(httpx, "post", limited)
    with pytest.raises(ExtractionError, match="Only openrouter/free"):
        extract(image.getvalue(), "image/png")
    assert calls == ["qwen/test:free"]
