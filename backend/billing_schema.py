"""Input rules for client billing. Money always uses Decimal."""

from datetime import date
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Currency = Literal["INR", "USD", "EUR", "GBP", "AUD", "CAD", "AED", "SGD"]
Money = Annotated[Decimal, Field(ge=0, max_digits=14, decimal_places=2)]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, allow_inf_nan=False)


class ClientInput(Input):
    name: str = Field(min_length=2, max_length=160)
    email: str = Field(default="", max_length=200, pattern=r"^$|^[^\s@]+@[^\s@]+\.[^\s@]+$")
    address: str = Field(default="", max_length=1000)
    currency: Currency = "INR"


class Line(Input):
    description: str = Field(min_length=2, max_length=300)
    quantity: Decimal = Field(gt=0, le=100000, decimal_places=3)
    unit_price: Money


class BillInput(Input):
    client_id: int = Field(gt=0)
    number: str = Field(min_length=2, max_length=50, pattern=r"^[A-Za-z0-9/_-]+$")
    issuer_name: str = Field(min_length=2, max_length=160)
    issuer_address: str = Field(default="", max_length=1000)
    issue_date: date
    due_date: date
    currency: Currency
    items: list[Line] = Field(min_length=1, max_length=50)
    tax_amount: Money = Decimal("0")
    notes: str = Field(default="", max_length=2000)
    actor: str = Field(min_length=2, max_length=100)

    @model_validator(mode="after")
    def check_dates(self):
        if self.due_date < self.issue_date:
            raise ValueError("Due date must be on or after the invoice date.")
        return self


class BillEdit(BillInput):
    version: int = Field(ge=1)


class Action(Input):
    version: int = Field(ge=1)
    actor: str = Field(min_length=2, max_length=100)
    note: str = Field(default="", max_length=1000)


class PaymentInput(Action):
    amount: Decimal = Field(gt=0, max_digits=14, decimal_places=2)
    currency: Currency
    paid_on: date
    reference: str = Field(min_length=2, max_length=150)
    request_id: str = Field(min_length=16, max_length=80, pattern=r"^[A-Za-z0-9-]+$")

    @model_validator(mode="after")
    def no_future_payment(self):
        if self.paid_on > date.today():
            raise ValueError("Payment date cannot be in the future.")
        return self
