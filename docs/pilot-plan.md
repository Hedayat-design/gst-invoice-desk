# Pilot plan: from synthetic demo to a real workflow

## Where it stands

GST Desk is a local prototype with synthetic data. It covers vendor bill review, client billing and part payments. The backend tests, frontend build and browser payment workflow passed during development.

Extraction has only had a smoke test: one synthetic invoice image was read successfully. The first-choice model, `qwen/qwen3.8-27b:free`, was rate limited at the time, so the free fallback router handled it.

I have not yet measured accuracy on real invoices, time saved or adoption.

## Scope

The app keeps two workflows separate:

1. **Vendor bills:** intake, extraction, ledger comparison, exception review and approval. Domestic purchases in INR only.
2. **Client invoices:** client records, drafts, issuing, voiding, printing, part payments, reversals and overdue balances, in several currencies.

Decisions behind that scope:

- **CSV first.** Import and export use CSV. I will add an adapter for an accounting platform once a pilot business shows which one it uses.
- **Currencies stay separate.** INR and USD balances are never added together, and no exchange rate is assumed.
- **The app never moves money.** Recording a payment is bookkeeping only; it doesn't start or verify a bank transfer.
- **Free models only.** The app never switches to a paid model by itself.
- **Tax rules wait for an accountant.** Tax amounts are entered and checked by hand. Foreign vendor costs, credit notes, GST returns and tax eligibility are out of scope until an accountant has advised on them.

## Discovery

I plan to start with my own video editing and social growth agency. I will watch how vendor bills are received, checked and recorded today, and ask:

- How many supplier invoices arrive each month, and through which channels?
- Who checks them, who pays them, and who chases missing information?
- Which ledger export is available? I need its column names and one anonymized example.
- Which errors keep happening? I want real examples, not assumed pain points.
- How long does one invoice take, including chasing missing fields?

## Milestones

1. Work through the four synthetic cases and note any friction in the review screen.
2. Get the owner's permission to send a small anonymized invoice set to the model provider, after reviewing its data policy.
3. Run 20 representative invoices and compare every extracted field with human-checked values. Unreadable and failed invoices count in the results.
4. Adapt the ledger import to the real Excel or Tally export. Confirm matching keys, dates, rounding tolerance and whether invoice numbers repeat across financial years.
5. Run the tool beside the existing process for a week, recording review time and corrections. The existing books stay the official record.
6. Add WhatsApp Business intake once account access is available, with signed webhooks, replay protection, retries and a failure queue.
7. Before hosting it for several users, add individual accounts and roles, database migrations, tested backups, upload and rate limits, retention rules and monitoring.

## What I will measure

| Measure | How to calculate |
| --- | --- |
| Manual baseline | Median active handling minutes across at least 20 invoices |
| Assisted review time | Same measurement on a comparable invoice set, including corrections |
| Field accuracy | Correct extracted fields / all expected fields, separately for each field |
| Exception quality | Human-confirmed mismatches vs false alarms and missed mismatches |
| Reliability | Successful extraction attempts / all attempts, including quota failures |
| Adoption | Invoices actually reviewed / invoices eligible for the pilot |

I will publish results with dates and sample sizes, and call this a deployment only once someone uses it in their actual work.
