from datetime import date, timedelta
from decimal import Decimal
from uuid import uuid4

from backend.billing import totals


def make_bill(client, **changes):
    customer = client.post(
        "/clients",
        json={
            "name": "Test Studio",
            "email": "test@example.com",
            "address": "Synthetic billing address",
            "currency": "USD",
        },
    ).json()
    payload = {
        "client_id": customer["id"],
        "number": "TEST-" + uuid4().hex[:8],
        "issuer_name": "Test Agency",
        "issuer_address": "Synthetic issuer address",
        "issue_date": str(date.today() - timedelta(days=10)),
        "due_date": str(date.today() - timedelta(days=1)),
        "currency": "USD",
        "items": [{"description": "Video editing", "quantity": "2", "unit_price": "100.00"}],
        "tax_amount": "0",
        "notes": "Synthetic only",
        "actor": "Tester",
        **changes,
    }
    response = client.post("/receivables", json=payload)
    assert response.status_code == 200, response.text
    return response.json(), payload


def action(bill, **changes):
    return {
        "version": bill["version"],
        "actor": "Tester",
        "note": "Synthetic workflow test",
        **changes,
    }


def issue(client, bill):
    response = client.post(f"/receivables/{bill['id']}/issue", json=action(bill))
    assert response.status_code == 200, response.text
    return response.json()


def payment(bill, **changes):
    return {
        **action(bill),
        "amount": "50.00",
        "currency": "USD",
        "paid_on": str(date.today()),
        "reference": "BANK-001",
        "request_id": str(uuid4()),
        **changes,
    }


def test_draft_edit_issue_and_client_snapshot(client):
    bill, payload = make_bill(client)
    assert bill["state"] == "draft"
    assert bill["total"] == "200.00"
    assert client.get("/receivables").json()["outstanding"] == {}
    payload["items"][0]["quantity"] = "3"
    response = client.post(
        f"/receivables/{bill['id']}/edit", json={**payload, "version": bill["version"]}
    )
    assert response.status_code == 200, response.text
    edited = response.json()
    assert edited["total"] == "300.00"
    issued = issue(client, edited)
    assert issued["state"] == "overdue"
    assert issued["data"]["client"]["name"] == "Test Studio"
    assert (
        client.post(
            f"/receivables/{bill['id']}/edit",
            json={**payload, "version": issued["version"]},
        ).status_code
        == 409
    )
    assert client.get("/receivables").json()["outstanding"] == {"USD": "300.00"}


def test_payment_replay_overpayment_and_reversal(client):
    bill, _ = make_bill(client)
    issued = issue(client, bill)
    payload = payment(issued)
    url = f"/receivables/{bill['id']}/payments"
    response = client.post(url, json=payload)
    assert response.status_code == 200, response.text
    paid = response.json()
    assert paid["paid"] == "50.00" and paid["balance"] == "150.00"
    replay = client.post(url, json=payload)
    assert replay.status_code == 200 and len(replay.json()["payments"]) == 1
    assert client.post(url, json={**payload, "amount": "51"}).status_code == 409
    assert (
        client.post(url, json=payment(paid, amount="151", reference="BANK-002")).status_code == 422
    )
    assert client.post(url, json=payment(paid, reference="bank-001")).status_code == 409
    assert client.post(f"/receivables/{bill['id']}/void", json=action(paid)).status_code == 409
    payment_id = paid["payments"][0]["id"]
    reversed_row = client.post(
        f"/receivables/{bill['id']}/payments/{payment_id}/reverse", json=action(paid)
    ).json()
    assert reversed_row["balance"] == "200.00"
    assert reversed_row["payments"][0]["reversed"] is True
    voided = client.post(f"/receivables/{bill['id']}/void", json=action(reversed_row))
    assert voided.status_code == 200 and voided.json()["state"] == "void"
    assert client.get("/receivables").json()["outstanding"] == {}
    history = client.get(f"/receivables/{bill['id']}").json()["history"]
    assert [e["action"] for e in history] == [
        "created",
        "issued",
        "payment_recorded",
        "payment_reversed",
        "voided",
    ]


def test_currency_dates_stale_versions_and_paid_status(client):
    bill, _ = make_bill(client)
    assert client.post(f"/receivables/{bill['id']}/payments", json=payment(bill)).status_code == 409
    issued = issue(client, bill)
    url = f"/receivables/{bill['id']}/payments"
    assert client.post(url, json=payment(bill)).status_code == 409
    assert client.post(url, json=payment(issued, currency="INR")).status_code == 422
    assert (
        client.post(
            url, json=payment(issued, paid_on=str(date.today() + timedelta(days=1)))
        ).status_code
        == 422
    )
    assert client.post(url, json=payment(issued, paid_on="2000-01-01")).status_code == 422
    paid = client.post(url, json=payment(issued, amount="200")).json()
    assert paid["state"] == "paid" and paid["balance"] == "0.00"


def test_duplicate_invoice_and_validation(client):
    bill, payload = make_bill(client)
    assert client.post("/receivables", json=payload).status_code == 409
    assert (
        client.post("/receivables", json={**payload, "due_date": "2000-01-01"}).status_code == 422
    )
    assert client.post("/receivables", json={**payload, "tax_amount": "NaN"}).status_code == 422
    assert client.post("/clients", json={"name": "  ", "email": "bad"}).status_code == 422


def test_demo_and_currency_totals(client):
    assert client.post("/billing-demo").status_code == 200
    data = client.get("/receivables").json()
    assert data["outstanding"] == {"USD": "2000.00", "INR": "5900.00"}
    assert {b["state"] for b in data["invoices"]} == {"draft", "unpaid", "overdue"}
    assert client.post("/billing-demo").status_code == 409
    export = client.get("/receivables/export")
    assert export.status_code == 200 and "DEMO-SALES-1" in export.text


def test_decimal_rounding():
    assert totals({"items": [{"quantity": "0.5", "unit_price": "0.05"}], "tax_amount": "0.01"}) == (
        Decimal("0.03"),
        Decimal("0.04"),
    )


def test_manual_vendor_save_and_settings(client):
    fields = {
        "supplier_name": "Manual supplier",
        "supplier_gstin": None,
        "invoice_number": "MAN-1",
        "invoice_date": None,
        "currency": "INR",
        "taxable_value": None,
        "cgst": None,
        "sgst": None,
        "igst": None,
        "total": None,
    }
    response = client.post("/invoices/manual", json=fields)
    assert response.status_code == 200
    row = response.json()
    fields["total"] = "100.00"
    saved = client.post(
        f"/invoices/{row['id']}/review",
        json={
            "action": "save",
            "reviewer": "Tester",
            "version": row["version"],
            "fields": fields,
        },
    )
    assert saved.status_code == 200 and saved.json()["status"] == "pending"
    assert saved.json()["fields"]["total"] == "100.00"
    assert "MANUAL ENTRY" in client.get(f"/invoices/{row['id']}/source").text
    settings = client.get("/settings")
    assert settings.status_code == 200 and "OPENROUTER_API_KEY" not in settings.text
    assert client.get("/ledger/template").status_code == 200


def test_billing_requires_auth(client):
    assert client.get("/receivables", headers={"Authorization": ""}).status_code == 401
    assert client.get("/clients", headers={"Authorization": ""}).status_code == 401
