"""Run one synthetic image through the configured free extraction path."""

import io
import sys
from pathlib import Path

from dotenv import load_dotenv
from PIL import Image, ImageDraw, ImageFont

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))
load_dotenv(root / ".env", override=True)

from backend.extraction import ExtractionError, extract  # noqa: E402

image = Image.new("RGB", (1000, 600), "white")
draw = ImageDraw.Draw(image)
font = ImageFont.load_default(size=26)
lines = [
    "SYNTHETIC INVOICE - NO REAL TRANSACTION",
    "Supplier: Demo Production Studio",
    "GSTIN: 18ABCDE1234F1Z5",
    "Invoice: TEST-002",
    "Date: 2026-09-29",
    "Currency: INR",
    "Taxable value: 1000.00",
    "CGST: 90.00",
    "SGST: 90.00",
    "IGST: 0.00",
    "Total: 1180.00",
]
for index, line in enumerate(lines):
    draw.text((20, 20 + index * 48), line, font=font, fill="black")
buffer = io.BytesIO()
image.save(buffer, format="PNG")
try:
    result = extract(buffer.getvalue(), "image/png")
    expected = {"invoice_number": "TEST-002", "currency": "INR", "total": "1180.00"}
    checks = {field: result.get(field) == value for field, value in expected.items()}
    print("Structured image extraction succeeded. Synthetic checks:", checks)
    sys.exit(0 if all(checks.values()) else 1)
except ExtractionError as error:
    print("Extraction could not complete:", error)
    sys.exit(1)
