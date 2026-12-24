# GST Desk

**Check supplier invoices against your ledger, with a person approving every one.**

![GST Desk overview screen with vendor reviews, exceptions, client invoices and outstanding balances](docs/gst-desk-preview.png)

## The problem

A small agency in India gets supplier invoices as photos and PDFs. Someone has to type in the details, check the GSTIN and tax, and compare each one with the ledger. Mistakes such as a missing GSTIN, a wrong total or a duplicate are easy to miss by hand.

GST Desk reads the invoice, compares it with the ledger and explains what doesn't match. A person then corrects, approves or rejects it. It also tracks the other side of the agency's money: client invoices, part payments and overdue balances.

```
Photo / PDF / manual entry -> extract fields -> compare with ledger -> flag exceptions -> human review -> approved CSV
```

**Built with:** FastAPI, Next.js, SQLite or Postgres, and OpenRouter for extraction.

**Status:** a working local prototype. Every company, invoice and payment in it is synthetic. No business uses it yet, and accuracy on real invoices has not been measured. The [pilot plan](docs/pilot-plan.md) covers how I intend to test it.

## What works in this version

- A Next.js review inbox with editable invoice fields, exception explanations, approval/rejection and audit history.
- FastAPI API with persistence; SQLite for local development and Postgres in Docker Compose.
- Synthetic demo without API keys: matched invoice, ledger mismatch, missing GSTIN, and missing ledger entry.
- JPG/PNG and text-based PDF extraction through OpenRouter with schema validation, nulls for missing fields, free-only model routing, and explicit failure messages.
- CSV ledger replacement using the sample column contract (export/map your Excel or Tally data first).
- Exact supplier GSTIN + invoice-number matching, decimal arithmetic, ₹1 tolerance, duplicate checks and currency gating. All invoices require human review.
- Approved-only CSV export with spreadsheet-formula escaping. Decisions retain before/after fields and exceptions at review time.
- Optional Langfuse generation spans containing model/timing metadata and token usage, without invoice contents.
- Manual vendor entry and saved review drafts, so bookkeeping continues when AI is unavailable.
- Client directory, editable invoice drafts, issuing/voiding, and printable invoices.
- Partial-payment records, duplicate/overpayment protection, reversals with reasons, and an activity trail. Recording or reversing a payment never transfers or refunds money.
- Overdue invoices and outstanding balances kept separately in INR, USD, EUR, GBP, AUD, CAD, AED and SGD.
- Overview, ledger viewer, CSV templates and a connection-status screen that never displays keys.

This is a local pilot, not a deployed client project. Direct WhatsApp/email intake, native Excel files, Tally write-back, scanned PDF OCR, multi-tenant access, bank synchronization, return filing and automatic international tax treatment are not implemented. Client invoices support foreign currencies, but tax amounts are entered and verified manually. Scanned PDFs produce a clear request to upload a JPG/PNG instead. Upload one invoice per file, at most 10 MB / 10 PDF pages.

## Run locally (Windows PowerShell)

Prerequisites: Python 3.14 and Node.js 22 or later.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.lock.txt
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
cd web
npm.cmd ci
cd ..
powershell -ExecutionPolicy Bypass -File scripts/start-local.ps1
```

Open http://localhost:3000 and sign in with `APP_TOKEN` from `.env`. The example token is `local-demo-change-before-deployment`; it is only for local synthetic use. Enter a reviewer name in the top bar. In **Vendor bills**, choose **Load vendor demo** if the vendor workspace is empty. Approve the clean match, save corrections, or reject the incomplete invoice. **Manual entry** requires no AI key. Export approved entries from the vendor screen.

In **Client invoices**, choose **Load billing demo** if the client workspace is empty. It includes INR, USD and GBP invoices. Select the USD example and record a synthetic partial payment to see the balance change. To create your own, add a client with a billing address, create a draft with your issuer details and line items, then mark it issued. Use **Printable invoice** to print or save through the browser. Issuing does not send an email. Payments require a reference, correct currency and available balance. Reversals preserve the original record and require an explanation.

No model call occurs when loading demo records; these are predefined fixtures, not an extraction accuracy evaluation. Issued client invoices are immutable; edit drafts or void unpaid invoices and create replacements. Client details are copied into each invoice. There are no automatic exchange-rate conversions. Line totals round half-up to two decimal places before summing. Tax is a manually entered amount, not a tax-engine calculation.

The startup script prints the process IDs and writes logs under `data/`. Do not start a second copy on the same ports. To stop, use `Stop-Process -Id <printed-api-pid>,<printed-web-pid>`.

Alternatively run the servers in two terminals:

```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
# In another terminal:
cd web
npm.cmd run dev
```

## Enable actual extraction

Set `OPENROUTER_API_KEY` in your local `.env`, then restart the backend. Never paste the key into source files or commit it. The example selects `qwen/qwen3.8-27b:free`, with one `openrouter/free` fallback on rate limits or unavailable endpoints. Set `OPENROUTER_FALLBACK_MODEL=` to disable that fallback. Both models must be free, and requests enforce zero prompt/completion prices. Provider-facing schemas use simple nullable strings; strict money/date validation runs locally. There is no paid OCR or paid fallback. Free quota and provider capacity can still cause failures; use manual entry when unavailable.

The configured live image-extraction path passed a synthetic smoke test during development (invoice number, currency and total). This is not an accuracy benchmark on real invoices. To repeat that test, run `.\.venv\Scripts\python.exe scripts/check-extraction.py`; it sends a generated synthetic image and consumes up to two free requests.

Official references: [free router](https://openrouter.ai/openrouter/free), [structured outputs](https://openrouter.ai/docs/guides/features/structured-outputs), [usage limits](https://openrouter.ai/docs/api_reference/limits).

Photo contents and extracted PDF text are sent to the selected OpenRouter provider during live extraction. Use synthetic/anonymized data until the business approves the provider's data handling. Uploaded originals stay under ignored `data/`; credentials remain server-side. Langfuse is opt-in via its three `.env` values. Its hosted integration has not been exercised without credentials.

## Ledger format and review behavior

Use `samples/ledger.csv` as the template. Required columns: `supplier_name,supplier_gstin,invoice_number,invoice_date,currency,taxable_value,cgst,sgst,igst,total` (column order may vary). All cells must be populated; use ISO dates, `INR`, and decimal amounts without separators. CSV must be UTF-8, under 2 MB and at most 5,000 rows. Import replaces the workspace's ledger atomically after validation and recalculates displayed checks. This is a small single-workspace prototype; matching currently reads the ledger in memory.

GSTIN checks validate shape only, not registration status or checksum. Missing fields and non-INR currency block approval. Other exceptions can be overridden with a reason of at least 10 characters; this records a human exception, not an automated claim of tax compliance. Decisions are final in this version. The audit retains flags at the decision time, while displayed flags may change after a later ledger import. Supplier/invoice keys have no financial-year partition yet; use a single accounting period per workspace.

The shared workspace token is a pilot access gate. Reviewer names are self-reported, not individual authenticated identities. Add per-user accounts and roles before a multi-user business deployment.

## Docker / Postgres

Set a URL-safe `POSTGRES_PASSWORD` and a strong `APP_TOKEN` in `.env`, then:

```powershell
docker compose up --build -d
```

The web service binds only to `127.0.0.1:3000`. Postgres and the API are internal. On a VPS, place an HTTPS reverse proxy in front, preserve the request origin/host, enable `COOKIE_SECURE=true`, and add request-size and login rate limits. Turn `DEMO_ENABLED=false` for real records. Back up both named volumes, and test restores. Compose and Dockerfiles are provided; container startup and Postgres need verification on a working Docker engine before deployment. No VPS resources have been created.

## Verification

```powershell
.\.venv\Scripts\python.exe -m pytest backend/tests -q
cd web
npm.cmd run build
```

The 21 backend tests cover vendor matching/review/export, manual drafts, ledger imports, authentication, client invoice lifecycle, partial payments, replay protection, overpayments, currency/date validation, payment reversals, balances, and free-only model fallback. They make no external AI calls. The frontend production build and a browser partial-payment workflow also passed. Docker/Postgres and optional hosted tracing remain unverified.

## Code map

- `backend/main.py`: vendor intake, review and ledger endpoints.
- `backend/billing.py`: client invoices, payments and activity history.
- `backend/billing_schema.py`: billing input validation.
- `backend/extraction.py`: OpenRouter adapter and document input handling.
- `web/app/page.tsx`: sign-in, navigation and reviewer state.
- `web/components/`: one component per workspace screen; shared API/types live in `web/lib/`.

Frontend formatting: `cd web; npx prettier --write app components lib`. Python formatting: install Ruff in the local virtual environment, then run `python -m ruff format backend` and `python -m ruff check backend`. Formatter tools are for development, not required to run the app.

See [the pilot plan](docs/pilot-plan.md) for discovery questions, deployment gaps and how to measure actual business impact.

## Licence

[MIT](LICENSE)
