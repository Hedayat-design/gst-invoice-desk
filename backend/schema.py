from datetime import date
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field


class InvoiceData(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False, str_strip_whitespace=True)
    supplier_name: str | None
    supplier_gstin: str | None
    invoice_number: str | None
    invoice_date: date | None
    currency: str | None = Field(min_length=3, max_length=3)
    taxable_value: Decimal | None = Field(ge=0, max_digits=14, decimal_places=2)
    cgst: Decimal | None = Field(ge=0, max_digits=14, decimal_places=2)
    sgst: Decimal | None = Field(ge=0, max_digits=14, decimal_places=2)
    igst: Decimal | None = Field(ge=0, max_digits=14, decimal_places=2)
    total: Decimal | None = Field(ge=0, max_digits=14, decimal_places=2)


class Review(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    action: str = Field(pattern="^(approve|reject|save)$")
    reviewer: str = Field(min_length=2, max_length=100)
    note: str = Field(default="", max_length=2000)
    version: int
    fields: InvoiceData
