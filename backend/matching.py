"""Deterministic bookkeeping checks, not a GST filing or compliance engine."""

import re
from decimal import Decimal

MONEY_FIELDS = ("taxable_value", "cgst", "sgst", "igst", "total")


def key(fields):
    return (
        str(fields.get("supplier_gstin") or "").strip().upper(),
        str(fields.get("invoice_number") or "").strip().upper(),
    )


def check(fields, ledger):
    flags = []
    missing = [k for k, v in fields.items() if v is None or v == ""]
    if missing:
        flags.append("Missing fields: " + ", ".join(missing))
    if fields.get("currency") != "INR":
        flags.append("Only INR invoices are supported; currency must be verified")
    gstin, number = key(fields)
    if gstin and not re.fullmatch(r"[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]", gstin):
        flags.append("Supplier GSTIN format needs review")
    if all(fields.get(k) is not None for k in MONEY_FIELDS):
        parts = sum(Decimal(str(fields[k])) for k in MONEY_FIELDS[:-1])
        if abs(parts - Decimal(str(fields["total"]))) > Decimal("1.00"):
            flags.append("Invoice components do not add up to total (tolerance ₹1)")
        if Decimal(str(fields["igst"])) > 0 and any(
            Decimal(str(fields[k])) > 0 for k in ("cgst", "sgst")
        ):
            flags.append("Both IGST and CGST/SGST present")
    candidates = [r for r in ledger if key(r) == (gstin, number)] if gstin and number else []
    if not candidates:
        flags.append("No ledger entry matches supplier GSTIN and invoice number")
    elif len(candidates) > 1:
        flags.append("Multiple ledger entries match; resolve duplicates")
    else:
        row = candidates[0]
        for field in MONEY_FIELDS:
            if fields.get(field) is not None and abs(
                Decimal(str(fields[field])) - Decimal(str(row[field]))
            ) > Decimal("1.00"):
                flags.append(f"Ledger mismatch: {field}")
        if fields.get("invoice_date") and str(fields["invoice_date"]) != str(row["invoice_date"]):
            flags.append("Ledger mismatch: invoice_date")
    return flags
