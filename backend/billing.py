"""Client invoices and payment records. No bank transfers or messages."""

import csv
import io
from datetime import date, datetime, timedelta, timezone
from decimal import ROUND_HALF_UP, Decimal

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from sqlalchemy import JSON, Boolean, Column, Integer, Numeric, String, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from sqlalchemy.orm.exc import StaleDataError

from backend.billing_schema import (
    Action,
    BillEdit,
    BillInput,
    ClientInput,
    PaymentInput,
)
from backend.database import Base


class Client(Base):
    __tablename__ = "clients"
    id = Column(Integer, primary_key=True)
    data = Column(JSON, nullable=False)


class Bill(Base):
    __tablename__ = "client_invoices"
    id = Column(Integer, primary_key=True)
    number = Column(String(50), unique=True, nullable=False)
    data = Column(JSON, nullable=False)
    status = Column(String(20), default="draft", nullable=False)
    version = Column(Integer, default=1, nullable=False)
    __mapper_args__ = {"version_id_col": version}


class Payment(Base):
    __tablename__ = "payment_records"
    id = Column(Integer, primary_key=True)
    bill_id = Column(Integer, nullable=False, index=True)
    amount = Column(Numeric(14, 2), nullable=False)
    paid_on = Column(String(10), nullable=False)
    reference = Column(String(150), nullable=False)
    request_id = Column(String(80), unique=True, nullable=False)
    reversed = Column(Boolean, default=False, nullable=False)


class BillingEvent(Base):
    __tablename__ = "billing_events"
    id = Column(Integer, primary_key=True)
    bill_id = Column(Integer, nullable=False, index=True)
    data = Column(JSON, nullable=False)


def cents(value):
    return Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def totals(data):
    subtotal = sum(
        (cents(Decimal(i["quantity"]) * Decimal(i["unit_price"])) for i in data["items"]),
        Decimal("0"),
    )
    return cents(subtotal), cents(subtotal + Decimal(data["tax_amount"]))


def event(session, bill, actor, action, note="", **details):
    session.add(
        BillingEvent(
            bill_id=bill.id,
            data={
                "at": datetime.now(timezone.utc).isoformat(),
                "actor": actor,
                "action": action,
                "note": note,
                **details,
            },
        )
    )


def commit(session):
    try:
        session.commit()
    except (IntegrityError, StaleDataError) as exc:
        session.rollback()
        raise HTTPException(
            409,
            "This record changed or the invoice/reference already exists. Refresh and retry.",
        ) from exc


def get_bill(session, bill_id, version=None):
    bill = session.get(Bill, bill_id)
    if not bill:
        raise HTTPException(404, "Client invoice not found.")
    if version is not None and bill.version != version:
        raise HTTPException(409, "Invoice changed. Refresh before continuing.")
    return bill


def payment_rows(session, bill_id):
    return list(
        session.scalars(select(Payment).where(Payment.bill_id == bill_id).order_by(Payment.id))
    )


def present(bill, session):
    subtotal, total = totals(bill.data)
    payments = payment_rows(session, bill.id)
    paid = sum((p.amount for p in payments if not p.reversed), Decimal("0"))
    balance = total - paid
    overdue = (
        bill.status == "issued"
        and balance > 0
        and date.fromisoformat(bill.data["due_date"]) < date.today()
    )
    state = bill.status
    if state == "issued":
        state = (
            "paid" if balance == 0 else "overdue" if overdue else "partial" if paid else "unpaid"
        )
    return {
        "id": bill.id,
        "version": bill.version,
        "status": bill.status,
        "state": state,
        "data": bill.data,
        "subtotal": str(cents(subtotal)),
        "total": str(cents(total)),
        "paid": str(cents(paid)),
        "balance": str(cents(balance)),
        "overdue": overdue,
        "payments": [
            {
                "id": p.id,
                "amount": str(cents(p.amount)),
                "paid_on": p.paid_on,
                "reference": p.reference,
                "reversed": p.reversed,
            }
            for p in payments
        ],
    }


def snapshot(payload, session):
    client = session.get(Client, payload.client_id)
    if not client:
        raise HTTPException(422, "Choose an existing client.")
    data = payload.model_dump(mode="json", exclude={"actor", "version"})
    data["client"] = client.data.copy()
    _, total = totals(data)
    if total <= 0 or total > Decimal("999999999999.99"):
        raise HTTPException(
            422, "Invoice total must be positive and within the supported amount range."
        )
    return data


def router_for(db, auth):
    router = APIRouter(dependencies=[Depends(auth)])

    @router.get("/clients")
    def clients(session: Session = Depends(db)):
        return [
            {"id": c.id, **c.data}
            for c in session.scalars(select(Client).order_by(Client.id.desc()))
        ]

    @router.post("/clients")
    def create_client(payload: ClientInput, session: Session = Depends(db)):
        row = Client(data=payload.model_dump(mode="json"))
        session.add(row)
        commit(session)
        return {"id": row.id, **row.data}

    @router.get("/receivables")
    def receivables(session: Session = Depends(db)):
        rows = [present(b, session) for b in session.scalars(select(Bill).order_by(Bill.id.desc()))]
        balances = {}
        for row in rows:
            if row["status"] != "issued":
                continue
            currency = row["data"]["currency"]
            balances[currency] = balances.get(currency, Decimal("0")) + Decimal(row["balance"])
        return {
            "invoices": rows,
            "outstanding": {k: str(cents(v)) for k, v in balances.items()},
        }

    @router.post("/receivables")
    def create_invoice(payload: BillInput, session: Session = Depends(db)):
        data = snapshot(payload, session)
        row = Bill(
            number=payload.number.upper(),
            data={**data, "number": payload.number.upper()},
        )
        session.add(row)
        try:
            session.flush()
        except IntegrityError as exc:
            session.rollback()
            raise HTTPException(409, "Invoice number already exists.") from exc
        event(session, row, payload.actor, "created", invoice=row.data)
        commit(session)
        return present(row, session)

    @router.get("/receivables/export")
    def export(session: Session = Depends(db)):
        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow(
            [
                "number",
                "client",
                "currency",
                "due_date",
                "status",
                "total",
                "paid",
                "balance",
            ]
        )
        for bill in session.scalars(select(Bill).order_by(Bill.id)):
            row = present(bill, session)
            values = [
                bill.number,
                bill.data["client"]["name"],
                bill.data["currency"],
                bill.data["due_date"],
                row["state"],
                row["total"],
                row["paid"],
                row["balance"],
            ]
            writer.writerow(
                [
                    "'" + str(v) if str(v).lstrip().startswith(("=", "+", "-", "@")) else v
                    for v in values
                ]
            )
        return Response(
            output.getvalue(),
            media_type="text/csv",
            headers={"Content-Disposition": 'attachment; filename="client-invoices.csv"'},
        )

    @router.get("/receivables/{bill_id}")
    def detail(bill_id: int, session: Session = Depends(db)):
        row = present(get_bill(session, bill_id), session)
        row["history"] = [
            e.data
            for e in session.scalars(
                select(BillingEvent)
                .where(BillingEvent.bill_id == bill_id)
                .order_by(BillingEvent.id)
            )
        ]
        return row

    @router.post("/receivables/{bill_id}/edit")
    def edit(bill_id: int, payload: BillEdit, session: Session = Depends(db)):
        row = get_bill(session, bill_id, payload.version)
        if row.status != "draft":
            raise HTTPException(
                409,
                "Only drafts can be edited. Void an unpaid issued invoice and create a replacement.",
            )
        before = row.data.copy()
        row.data = {
            **snapshot(payload, session),
            "number": payload.number.upper(),
            "synthetic": before.get("synthetic", False),
        }
        row.number = payload.number.upper()
        event(session, row, payload.actor, "edited", before=before, after=row.data)
        commit(session)
        return present(row, session)

    @router.post("/receivables/{bill_id}/issue")
    def issue(bill_id: int, payload: Action, session: Session = Depends(db)):
        row = get_bill(session, bill_id, payload.version)
        if row.status != "draft":
            raise HTTPException(409, "Only drafts can be issued.")
        if not row.data["issuer_address"] or not row.data["client"]["address"]:
            raise HTTPException(422, "Enter both issuer and client addresses before issuing.")
        if date.fromisoformat(row.data["issue_date"]) > date.today():
            raise HTTPException(422, "The invoice date cannot be in the future when issuing.")
        row.status = "issued"
        event(session, row, payload.actor, "issued", payload.note)
        commit(session)
        return present(row, session)

    @router.post("/receivables/{bill_id}/void")
    def void(bill_id: int, payload: Action, session: Session = Depends(db)):
        row = get_bill(session, bill_id, payload.version)
        if row.status == "void" or any(not p.reversed for p in payment_rows(session, row.id)):
            raise HTTPException(
                409,
                "Reverse active payment records before voiding. Already void invoices cannot change.",
            )
        if len(payload.note) < 10:
            raise HTTPException(422, "Explain why this invoice is void (at least 10 characters).")
        row.status = "void"
        event(session, row, payload.actor, "voided", payload.note)
        commit(session)
        return present(row, session)

    @router.post("/receivables/{bill_id}/payments")
    def record_payment(bill_id: int, payload: PaymentInput, session: Session = Depends(db)):
        previous = session.scalar(select(Payment).where(Payment.request_id == payload.request_id))
        if previous:
            bill = get_bill(session, bill_id)
            if (
                previous.bill_id != bill_id
                or previous.amount != payload.amount
                or previous.reference != payload.reference
                or previous.paid_on != str(payload.paid_on)
                or bill.data["currency"] != payload.currency
            ):
                raise HTTPException(
                    409, "This request ID was already used for a different payment."
                )
            return present(bill, session)
        row = get_bill(session, bill_id, payload.version)
        if row.status != "issued":
            raise HTTPException(409, "Payments can only be recorded for issued invoices.")
        if payload.currency != row.data["currency"]:
            raise HTTPException(
                422,
                "Payment currency must match the invoice. Record conversion externally first.",
            )
        if payload.paid_on < date.fromisoformat(row.data["issue_date"]):
            raise HTTPException(422, "Payment date cannot be before the invoice date.")
        if payload.amount > Decimal(present(row, session)["balance"]):
            raise HTTPException(422, "Payment exceeds the outstanding balance.")
        if any(
            p.reference.casefold() == payload.reference.casefold() and not p.reversed
            for p in payment_rows(session, row.id)
        ):
            raise HTTPException(409, "This payment reference is already recorded on the invoice.")
        row.version += 1  # Optimistic lock: concurrent payments cannot both use the same balance.
        session.add(
            Payment(
                bill_id=row.id,
                amount=payload.amount,
                paid_on=str(payload.paid_on),
                reference=payload.reference,
                request_id=payload.request_id,
            )
        )
        event(
            session,
            row,
            payload.actor,
            "payment_recorded",
            payload.note,
            amount=str(payload.amount),
            reference=payload.reference,
        )
        commit(session)
        return present(row, session)

    @router.post("/receivables/{bill_id}/payments/{payment_id}/reverse")
    def reverse(bill_id: int, payment_id: int, payload: Action, session: Session = Depends(db)):
        row = get_bill(session, bill_id, payload.version)
        payment = session.get(Payment, payment_id)
        if not payment or payment.bill_id != bill_id or payment.reversed:
            raise HTTPException(409, "This payment record is missing or already reversed.")
        if len(payload.note) < 10:
            raise HTTPException(
                422,
                "Explain the correction (at least 10 characters). This does not refund money.",
            )
        payment.reversed = True
        row.version += 1
        event(
            session,
            row,
            payload.actor,
            "payment_reversed",
            payload.note,
            payment_id=payment.id,
        )
        commit(session)
        return present(row, session)

    @router.post("/billing-demo")
    def demo(session: Session = Depends(db)):
        import os

        if os.getenv("DEMO_ENABLED", "false").lower() != "true":
            raise HTTPException(403, "Demo loading is disabled.")
        if session.scalar(select(Client.id).limit(1)) or session.scalar(select(Bill.id).limit(1)):
            raise HTTPException(409, "Load billing samples only into an empty client workspace.")
        today = date.today()
        examples = [
            ("Demo Assam Brand", "INR", "10000", "1800", "issued"),
            ("Demo London Studio", "GBP", "1200", "0", "draft"),
            ("Demo New York Media", "USD", "2000", "0", "issued"),
        ]
        for index, (name, currency, price, tax, status) in enumerate(examples):
            client = Client(
                data={
                    "name": name,
                    "email": "demo@example.com",
                    "address": "Synthetic address — replace before real use",
                    "currency": currency,
                }
            )
            session.add(client)
            session.flush()
            data = BillInput(
                client_id=client.id,
                number=f"DEMO-SALES-{index + 1}",
                issuer_name="Demo Creative Agency",
                issuer_address="Synthetic issuer address",
                issue_date=today - timedelta(days=20),
                due_date=today + timedelta(days=10 if index else -5),
                currency=currency,
                items=[
                    {
                        "description": "Video editing and social content",
                        "quantity": "1",
                        "unit_price": price,
                    }
                ],
                tax_amount=tax,
                notes="SYNTHETIC DEMO. Tax amount is illustrative. Not a tax-compliance document.",
                actor="Demo loader",
            )
            bill = Bill(
                number=data.number,
                data={**snapshot(data, session), "synthetic": True},
                status=status,
            )
            session.add(bill)
            session.flush()
            event(session, bill, "Demo loader", "demo_created")
            if index == 0:
                session.add(
                    Payment(
                        bill_id=bill.id,
                        amount=Decimal("5900"),
                        paid_on=str(today - timedelta(days=8)),
                        reference="DEMO-DEPOSIT",
                        request_id="demo-payment-00001",
                    )
                )
        commit(session)
        return {"loaded": 3}

    return router
