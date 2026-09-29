import csv
import hashlib
import io
import json
import os
import secrets
import time
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path

from fastapi import Depends, FastAPI, Header, HTTPException, UploadFile
from fastapi.responses import FileResponse, Response
from sqlalchemy import JSON, Column, Integer, String, Text, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.billing import router_for
from backend.database import DATA, ROOT, Base, engine
from backend.extraction import ExtractionError, extract
from backend.matching import check, key
from backend.schema import InvoiceData, Review


class Invoice(Base):
    __tablename__ = "invoices"
    id = Column(Integer, primary_key=True)
    digest = Column(String(64), unique=True, nullable=False)
    filename = Column(String(240), nullable=False)
    mime = Column(String(80), nullable=False)
    fields = Column(JSON, nullable=False)
    original = Column(JSON, nullable=False)
    status = Column(String(30), default="pending", nullable=False)
    created_at = Column(String(40), nullable=False)
    extraction_ms = Column(Integer, default=0)
    version = Column(Integer, default=1, nullable=False)
    synthetic = Column(Integer, default=0)
    __mapper_args__ = {"version_id_col": version}


class Ledger(Base):
    __tablename__ = "ledger"
    id = Column(Integer, primary_key=True)
    fields = Column(JSON, nullable=False)


class Audit(Base):
    __tablename__ = "audit"
    id = Column(Integer, primary_key=True)
    invoice_id = Column(Integer, nullable=False)
    created_at = Column(String(40), nullable=False)
    reviewer = Column(String(100), nullable=False)
    action = Column(String(30), nullable=False)
    note = Column(Text, nullable=False)
    details = Column(JSON, nullable=False)


def now():
    return datetime.now(timezone.utc).isoformat()


@asynccontextmanager
async def lifespan(app):
    if not os.getenv("APP_TOKEN"):
        raise RuntimeError("Set APP_TOKEN in .env before starting the server.")
    Base.metadata.create_all(engine)
    yield


app = FastAPI(title="GST Review", lifespan=lifespan)


def auth(authorization: str = Header(default="")):
    expected = os.getenv("APP_TOKEN", "")
    if not expected or not secrets.compare_digest(authorization, f"Bearer {expected}"):
        raise HTTPException(401, "Sign in with the workspace access token.")


def db():
    with Session(engine) as session:
        yield session


app.include_router(router_for(db, auth))


@app.get("/settings", dependencies=[Depends(auth)])
def settings(session: Session = Depends(db)):
    session.execute(text("SELECT 1"))
    return {
        "database": "connected",
        "model": os.getenv("OPENROUTER_MODEL", "openrouter/free"),
        "key_configured": bool(os.getenv("OPENROUTER_API_KEY")),
        "demo_enabled": os.getenv("DEMO_ENABLED", "false").lower() == "true",
        "tracing_configured": bool(
            os.getenv("LANGFUSE_PUBLIC_KEY") and os.getenv("LANGFUSE_SECRET_KEY")
        ),
    }


def ledger_rows(session):
    return [r.fields for r in session.scalars(select(Ledger))]


def flags_for(invoice, session):
    flags = check(invoice.fields, ledger_rows(session))
    invoice_key = key(invoice.fields)
    if all(invoice_key) and any(
        other.id != invoice.id and other.status != "rejected" and key(other.fields) == invoice_key
        for other in session.scalars(select(Invoice))
    ):
        flags.append("Duplicate supplier GSTIN and invoice number in intake")
    return flags


def serialize(invoice, session):
    return {
        "id": invoice.id,
        "filename": invoice.filename,
        "fields": invoice.fields,
        "original": invoice.original,
        "status": invoice.status,
        "flags": flags_for(invoice, session),
        "created_at": invoice.created_at,
        "extraction_ms": invoice.extraction_ms,
        "version": invoice.version,
        "synthetic": bool(invoice.synthetic),
    }


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/invoices", dependencies=[Depends(auth)])
def list_invoices(session: Session = Depends(db)):
    rows = list(session.scalars(select(Invoice).order_by(Invoice.id.desc())))
    return {
        "invoices": [serialize(r, session) for r in rows],
        "ledger_count": len(ledger_rows(session)),
        "live_extraction_ready": bool(os.getenv("OPENROUTER_API_KEY")),
        "demo_enabled": os.getenv("DEMO_ENABLED", "false").lower() == "true",
    }


@app.post("/invoices", dependencies=[Depends(auth)])
def upload_invoice(file: UploadFile, session: Session = Depends(db)):
    raw = file.file.read(10 * 1024 * 1024 + 1)
    if not raw or len(raw) > 10 * 1024 * 1024:
        raise HTTPException(413, "Upload a nonempty file up to 10 MB.")
    if raw.startswith(b"%PDF-"):
        mime = "application/pdf"
    elif raw.startswith(b"\x89PNG\r\n\x1a\n"):
        mime = "image/png"
    elif raw.startswith(b"\xff\xd8\xff"):
        mime = "image/jpeg"
    else:
        raise HTTPException(415, "Use a PDF, JPG or PNG invoice.")
    digest = hashlib.sha256(raw).hexdigest()
    existing = session.scalar(select(Invoice).where(Invoice.digest == digest))
    if existing:
        raise HTTPException(409, f"This exact file is already invoice #{existing.id}.")
    start = time.monotonic()
    try:
        fields = extract(raw, mime)
    except ExtractionError as exc:
        raise HTTPException(422, str(exc)) from exc
    row = Invoice(
        digest=digest,
        filename=Path(file.filename or "invoice").name[:240],
        mime=mime,
        fields=fields,
        original=fields.copy(),
        created_at=now(),
        extraction_ms=int((time.monotonic() - start) * 1000),
    )
    (DATA / digest).write_bytes(raw)
    session.add(row)
    try:
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        raise HTTPException(409, "This file was uploaded by another request.") from exc
    return serialize(row, session)


@app.post("/invoices/manual", dependencies=[Depends(auth)])
def manual_invoice(fields: InvoiceData, session: Session = Depends(db)):
    data = fields.model_dump(mode="json")
    if not data.get("supplier_name") and not data.get("invoice_number"):
        raise HTTPException(422, "Enter at least a supplier name or invoice number.")
    digest = secrets.token_hex(32)
    row = Invoice(
        digest=digest,
        filename="Manually entered invoice",
        mime="text/plain",
        fields=data,
        original=data.copy(),
        created_at=now(),
    )
    (DATA / digest).write_text(
        "MANUAL ENTRY — verify against the original invoice\n" + json.dumps(data, indent=2),
        encoding="utf-8",
    )
    session.add(row)
    session.commit()
    return serialize(row, session)


@app.get("/invoices/{invoice_id}/source", dependencies=[Depends(auth)])
def source(invoice_id: int, session: Session = Depends(db)):
    row = session.get(Invoice, invoice_id)
    if not row:
        raise HTTPException(404, "Invoice not found.")
    if row.synthetic:
        return Response(
            "SYNTHETIC DEMO — NOT A TAX INVOICE\n\n" + json.dumps(row.original, indent=2),
            media_type="text/plain",
        )
    path = DATA / row.digest
    if not path.exists():
        raise HTTPException(404, "Source file unavailable. Restore it from backup.")
    return FileResponse(
        path,
        media_type=row.mime,
        headers={"Content-Disposition": "inline", "X-Content-Type-Options": "nosniff"},
    )


@app.post("/ledger", dependencies=[Depends(auth)])
def import_ledger(file: UploadFile, session: Session = Depends(db)):
    raw = file.file.read(2 * 1024 * 1024 + 1)
    if len(raw) > 2 * 1024 * 1024:
        raise HTTPException(413, "Ledger CSV must be under 2 MB.")
    try:
        reader = csv.DictReader(io.StringIO(raw.decode("utf-8-sig")))
        required = set(InvoiceData.model_fields)
        if not required.issubset(set(reader.fieldnames or [])):
            raise ValueError("missing headers")
        rows = []
        for record in reader:
            if len(rows) >= 5000:
                raise ValueError("too many rows")
            parsed = InvoiceData.model_validate(
                {k: record[k] or None for k in required}
            ).model_dump(mode="json")
            if any(value is None or value == "" for value in parsed.values()):
                raise ValueError("empty ledger value")
            rows.append(parsed)
        if not rows:
            raise ValueError("empty ledger")
    except (ValueError, UnicodeError, csv.Error, KeyError, TypeError) as exc:
        raise HTTPException(
            422,
            "Invalid CSV. Use the sample headers, ISO dates and plain numeric amounts; all fields are required (maximum 5,000 rows).",
        ) from exc
    # Atomic replacement: validation finishes before changing the existing ledger.
    session.query(Ledger).delete()
    session.add_all([Ledger(fields=r) for r in rows])
    session.add(
        Audit(
            invoice_id=0,
            created_at=now(),
            reviewer="workspace",
            action="ledger_import",
            note=f"Replaced ledger with {len(rows)} rows",
            details={},
        )
    )
    session.commit()
    return {"imported": len(rows)}


@app.get("/ledger", dependencies=[Depends(auth)])
def show_ledger(session: Session = Depends(db)):
    return ledger_rows(session)


@app.get("/ledger/template", dependencies=[Depends(auth)])
def ledger_template():
    return FileResponse(
        ROOT / "samples" / "ledger.csv",
        media_type="text/csv",
        filename="ledger-template.csv",
    )


@app.post("/invoices/{invoice_id}/review", dependencies=[Depends(auth)])
def review(invoice_id: int, payload: Review, session: Session = Depends(db)):
    from sqlalchemy.orm.exc import StaleDataError

    row = session.get(Invoice, invoice_id)
    if not row:
        raise HTTPException(404, "Invoice not found.")
    if row.version != payload.version or row.status != "pending":
        raise HTTPException(409, "This invoice changed or was already reviewed. Refresh the queue.")
    before = row.fields.copy()
    row.fields = payload.fields.model_dump(mode="json")
    with session.no_autoflush:
        flags = flags_for(row, session)
    if payload.action == "approve" and row.fields.get("currency") != "INR":
        raise HTTPException(422, "Only INR invoices can be approved in this workflow.")
    if payload.action == "approve" and any(v is None or v == "" for v in row.fields.values()):
        raise HTTPException(422, "Complete all invoice fields before approving.")
    if (
        payload.action != "save"
        and (flags or payload.action == "reject")
        and len(payload.note.strip()) < 10
    ):
        raise HTTPException(
            422,
            "Add a review note of at least 10 characters explaining the flags or rejection.",
        )
    row.status = {"approve": "approved", "reject": "rejected", "save": "pending"}[payload.action]
    row.version += 1
    session.add(
        Audit(
            invoice_id=row.id,
            created_at=now(),
            reviewer=payload.reviewer.strip(),
            action=payload.action,
            note=payload.note.strip(),
            details={"before": before, "after": row.fields, "flags_at_review": flags},
        )
    )
    try:
        session.commit()
    except StaleDataError as exc:
        session.rollback()
        raise HTTPException(
            409, "Another reviewer updated this invoice. Refresh the queue."
        ) from exc
    return serialize(row, session)


@app.get("/invoices/{invoice_id}/audit", dependencies=[Depends(auth)])
def audit(invoice_id: int, session: Session = Depends(db)):
    return [
        {
            "at": r.created_at,
            "reviewer": r.reviewer,
            "action": r.action,
            "note": r.note,
            "details": r.details,
        }
        for r in session.scalars(
            select(Audit).where(Audit.invoice_id == invoice_id).order_by(Audit.id)
        )
    ]


@app.get("/export", dependencies=[Depends(auth)])
def export(session: Session = Depends(db)):
    output = io.StringIO()
    writer = csv.DictWriter(output, fieldnames=list(InvoiceData.model_fields))
    writer.writeheader()
    for row in session.scalars(select(Invoice).where(Invoice.status == "approved")):
        # Prevent spreadsheet formulas embedded in model-extracted strings.
        writer.writerow(
            {
                k: "'" + str(v) if str(v).lstrip().startswith(("=", "+", "-", "@")) else v
                for k, v in row.fields.items()
            }
        )
    return Response(
        output.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="approved-invoices.csv"'},
    )


@app.post("/demo", dependencies=[Depends(auth)])
def demo(session: Session = Depends(db)):
    if os.getenv("DEMO_ENABLED", "false").lower() != "true":
        raise HTTPException(403, "Demo loading is disabled.")
    if session.scalar(select(Invoice.id).limit(1)) or session.scalar(select(Ledger.id).limit(1)):
        raise HTTPException(409, "Load the demo only into an empty workspace.")
    examples = json.loads((ROOT / "samples" / "invoices.json").read_text(encoding="utf-8"))
    for index, fields in enumerate(examples):
        fields = InvoiceData.model_validate(fields).model_dump(mode="json")
        session.add(
            Invoice(
                digest=f"synthetic-{index}",
                filename=f"demo-agency-vendor-{index + 1}.json",
                mime="text/plain",
                fields=fields,
                original=fields.copy(),
                created_at=now(),
                synthetic=1,
            )
        )
    with (ROOT / "samples" / "ledger.csv").open(encoding="utf-8", newline="") as handle:
        session.add_all(
            [
                Ledger(fields=InvoiceData.model_validate(r).model_dump(mode="json"))
                for r in csv.DictReader(handle)
            ]
        )
    session.commit()
    return {"loaded": len(examples)}
