# From synthetic demo to a real workflow

Current status: local prototype with vendor review, client billing, partial-payment tracking and synthetic agency data. The backend tests, frontend build, browser payment workflow and a live synthetic image-extraction smoke test passed. No business adoption, real-invoice accuracy, time savings or deployment outcomes have been measured yet.

## Agreed product direction

Support both sides of agency finances in separate workflows:

1. Vendor bills: intake, extraction, ledger comparison, exception review and approval. The current prototype covers this with synthetic data.
2. Client receivables: client records, editable drafts, issuing/voiding, printing, partial-payment entries, reversals, outstanding balances, and overdue status. These are implemented locally. Recording payment never initiates a transfer or implies bank verification.

Use the app's database as the initial tracking workspace. Keep CSV import/export as the first interchange format, then add adapters for whichever external accounting platform a pilot business actually uses. "Any platform" means extensible adapters, not a claim that every provider is already integrated.

Build receivables first with synthetic Indian and international clients. Keep balances separate by currency; do not total INR and USD together or infer exchange rates. Configure invoice/tax treatment only after business details and accountant requirements are known. Sending invoices or payment reminders requires a separate explicitly authorized communication workflow.

Selected extraction model: `qwen/qwen3.8-27b:free`. OpenRouter's model page lists image input and JSON-schema structured outputs: https://openrouter.ai/qwen/qwen3.8-27b:free . Verify actual endpoint behavior using a locally configured key before claiming live extraction works. Keep free-only pricing constraints and never switch to a paid fallback automatically.

The local OpenRouter key has been authenticated without displaying it. Qwen was rate limited during testing; a free-router fallback with a compatible schema successfully extracted a synthetic invoice image. Next input needed is representative anonymized agency invoices and actual accounting-export columns, to validate usefulness and accuracy.

## Discovery with your agency

Start with your own AI video editing and social growth agency as the discovery partner. Observe how someone receives, checks and records vendor bills today. Ask:

- How many Indian supplier invoices arrive each month, and through which channels?
- Who verifies them, who pays them, and who resolves missing information?
- Which ledger export is actually available? Obtain the column names and one anonymized example.
- Which errors happen repeatedly? Ask for concrete examples rather than assumed pain points.
- How long does one invoice take, including chasing missing fields?

The vendor workflow handles domestic purchases in INR. Client billing supports multiple currencies with separate balances and manually verified tax amounts. Foreign-currency vendor costs, export/service classification, credit notes, GST return preparation, and tax eligibility decisions remain separate scopes. Decide their treatment with the firm's accountant before adding rules. Sample tax values are illustrative, not tax advice or verified registrations.

## Pilot milestones

1. Exercise the four synthetic cases and record friction in the review screen.
2. Obtain the owner's permission to process a small anonymized invoice set with the selected model provider. Review its data policy before using actual documents.
3. Configure an OpenRouter key locally, run 20 representative invoices, and compare every extracted field against human-labelled truth. Keep unreadable and failed cases in the denominator.
4. Adapt the ledger importer to the actual Excel/Tally export. Preserve original rows and confirm matching keys, dates, rounding tolerance, and whether invoice numbers repeat across financial years.
5. Run the tool alongside the existing workflow for a week. Record review time and corrections; do not replace bookkeeping records yet.
6. Add direct WhatsApp Business intake only after business account access is available: signed webhooks, permitted media retrieval, replay protection, durable jobs, retries, and a failure queue.
7. Before a hosted multi-user pilot, add individual identities/roles, secure deployment, database migrations, backups with a restore test, upload/rate limits at the proxy, retention rules, monitoring and accounting-period boundaries.

## Evidence to collect

| Measure | How to calculate |
| --- | --- |
| Manual baseline | Median active handling minutes across at least 20 invoices |
| Assisted review time | Same measurement on a comparable invoice set, including corrections |
| Field accuracy | Correct extracted fields / all expected fields, separately for each field |
| Exception quality | Human-confirmed mismatches vs false alarms and missed mismatches |
| Reliability | Successful extraction attempts / all attempts, including quota failures |
| Adoption | Invoices actually reviewed / invoices eligible for the pilot |

Keep dates, sample sizes, screenshots, anonymized traces and owner feedback. Describe this as a real deployment only after someone uses it in their actual work. Avoid invented impact numbers.
