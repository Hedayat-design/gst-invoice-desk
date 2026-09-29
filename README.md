# FDE Portfolio Project 1

**GST Desk** — invoice intake, ledger matching and human review for a small Indian business. The initial dataset represents vendor bills for an AI video editing/social media agency. All sample entities and invoices are synthetic.

## What works in this version

- A Next.js review inbox with editable invoice fields, exception explanations, approval/rejection and audit history.
- FastAPI API with persistence; SQLite for local development and Postgres in Docker Compose.
- Synthetic demo without API keys: matched invoice, ledger mismatch, missing GSTIN, and missing ledger entry.
- JPG/PNG and text-based PDF extraction through OpenRouter with schema validation, nulls for missing fields, free-only model routing, and explicit failure messages.
- CSV ledger replacement using the sample column contract (export/map your Excel or Tally data first).
- Exact supplier GSTIN + invoice-number matching, decimal arithmetic, ₹1 tolerance, duplicate checks and currency gating. All invoices require human review.
- Approved-only CSV export with spreadsheet-formula escaping. Decisions retain before/after fields and exceptions at review time.
- Optional Langfuse generation spans containing model/timing metadata and token usage, without invoice contents.

This is a local pilot, not a deployed client project. Direct WhatsApp intake, native Excel files, Tally write-back, scanned PDF OCR, multi-tenant access, return filing and international invoice treatment are not implemented. Scanned PDFs produce a clear request to upload a JPG/PNG instead. Upload one invoice per file, at most 10 MB / 10 PDF pages.

## Run locally (Windows PowerShell)

Prerequisites: Python 3.14 and Node.js 22 or later.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.lock.txt
Copy-Item .env.example .env
cd web
npm.cmd ci
cd ..
powershell -ExecutionPolicy Bypass -File scripts/start-local.ps1
```

Open http://localhost:3000 and sign in with `APP_TOKEN` from `.env`. The example token is `local-demo-change-before-deployment`; it is only for local synthetic use. Choose **Load sample workspace**, then select an invoice. Approve the clean match, review the amount mismatch with an explanatory note, or reject the incomplete invoice. Export approved entries from the sidebar. No model call occurs when loading demo records; these are predefined field fixtures, not an extraction accuracy evaluation.

The startup script prints the process IDs and writes logs under `data/`. Do not start a second copy on the same ports. To stop, use `Stop-Process -Id <printed-api-pid>,<printed-web-pid>`.

Alternatively run the servers in two terminals:

```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
# In another terminal:
cd web
npm.cmd run dev
```

## Enable actual extraction

Set `OPENROUTER_API_KEY` in your local `.env`, then restart the backend. Never paste the key into source files or commit it. Keep `OPENROUTER_MODEL=openrouter/free` or select a compatible model ending in `:free`. The backend refuses paid model names and sets zero prompt/completion price limits. It uses no paid OCR plugin or paid fallback. Free quota, image support and structured-output capacity can vary; failed extraction is reported without approval. Live model extraction needs a separate validation run with your key.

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

The backend tests cover demo matching, approval/export, missing fields, exception notes, stale decisions, authentication, atomic ledger import, duplicate files, currency gating, CSV formula safety, invalid sources and mocked OpenRouter responses/quota errors. They make no external AI calls.

See [the pilot plan](docs/pilot-plan.md) for discovery questions, deployment gaps and how to measure actual business impact.
