"use client";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { api, money, today } from "../lib/api";
import { Bill, Client, Receivables } from "../lib/types";
import BillEditor from "./bill-editor";
import { Badge, Empty, Feedback, Heading, Input, useAction } from "./shared";

function PaymentForm({
  bill,
  reviewer,
  done,
}: {
  bill: Bill;
  reviewer: string;
  done: () => Promise<void>;
}) {
  const action = useAction();
  const requestId = useRef("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    requestId.current ||= crypto.randomUUID();
    const values = Object.fromEntries(new FormData(form));
    action.run(async () => {
      await api(`receivables/${bill.id}/payments`, {
        ...values,
        currency: bill.data.currency,
        version: bill.version,
        actor: reviewer,
        request_id: requestId.current,
      });
      requestId.current = "";
      form.reset();
      await done();
    }, "Payment recorded. No money was transferred.");
  }
  return (
    <form
      className="payment-form"
      onSubmit={submit}
      onChange={() => {
        requestId.current = "";
      }}
    >
      <h3>Record a received payment</h3>
      <Feedback {...action} />
      <div className="form-grid">
        <Input
          label={`Amount (${bill.data.currency})`}
          type="number"
          name="amount"
          min="0.01"
          max={bill.balance}
          step="0.01"
          required
        />
        <Input
          label="Payment date"
          name="paid_on"
          type="date"
          defaultValue={today()}
          min={bill.data.issue_date}
          max={today()}
          required
        />
      </div>
      <Input
        label="Bank / platform reference"
        name="reference"
        required
        minLength={2}
        maxLength={150}
      />
      <Input label="Payment note (optional)" name="note" maxLength={1000} />
      <p className="muted">
        Record only payments verified in your bank or payment platform.
      </p>
      <button
        className="primary"
        disabled={action.busy || reviewer.trim().length < 2}
      >
        Record payment
      </button>
    </form>
  );
}

export default function Billing({
  reviewer,
  demoEnabled,
}: {
  reviewer: string;
  demoEnabled: boolean;
}) {
  const [data, setData] = useState<Receivables>({
    invoices: [],
    outstanding: {},
  });
  const [clients, setClients] = useState<Client[]>([]);
  const [selected, setSelected] = useState<Bill | null>(null);
  const [editing, setEditing] = useState(false);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [note, setNote] = useState("");
  const action = useAction();
  const refresh = useCallback(async () => {
    const [invoices, directory] = await Promise.all([
      api<Receivables>("receivables"),
      api<Client[]>("clients"),
    ]);
    setData(invoices);
    setClients(directory);
  }, []);
  useEffect(() => {
    refresh().catch((e) => action.setError(e.message));
  }, [refresh]);
  async function open(id: number) {
    setSelected(await api<Bill>(`receivables/${id}`));
    setNote("");
  }
  async function changed() {
    await refresh();
    if (selected) await open(selected.id);
  }
  function transition(route: string) {
    if (!selected) return;
    action.run(
      async () => {
        await api(`receivables/${selected.id}/${route}`, {
          version: selected.version,
          actor: reviewer,
          note,
        });
        await changed();
      },
      route === "issue"
        ? "Invoice marked as issued. No email was sent."
        : "Invoice voided; history retained.",
    );
  }
  const visible = data.invoices.filter(
    (b) =>
      (filter === "all" || b.state === filter) &&
      `${b.data.number} ${b.data.client.name}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  return (
    <>
      <Heading
        title="Client invoices"
        subtitle="Draft invoices. Track receipts. Know what is still owed."
      >
        <a className="button-link" href="/api/receivables/export">
          Export CSV ↓
        </a>
        <button
          className="primary"
          onClick={() => {
            setSelected(null);
            setEditing(true);
          }}
        >
          ＋ Create invoice
        </button>
      </Heading>
      <Feedback {...action} />
      <div className="currency-cards">
        {Object.entries(data.outstanding).map(([currency, balance]) => (
          <article className="panel" key={currency}>
            <small>Outstanding · {currency}</small>
            <strong>{money(balance, currency)}</strong>
          </article>
        ))}
      </div>
      {demoEnabled && !clients.length && !data.invoices.length && (
        <div className="demo-banner">
          <p>
            Try domestic and international examples with an overdue invoice and
            a partial payment.
          </p>
          <button
            disabled={action.busy}
            onClick={() =>
              action.run(async () => {
                await api("billing-demo", {});
                await refresh();
              }, "Synthetic client billing examples loaded.")
            }
          >
            Load billing demo
          </button>
        </div>
      )}
      {editing ? (
        <BillEditor
          key={selected?.id || "new"}
          clients={clients}
          bill={selected || undefined}
          reviewer={reviewer}
          cancel={() => setEditing(false)}
          done={async (bill) => {
            await refresh();
            await open(bill.id);
            setEditing(false);
          }}
        />
      ) : (
        <div className="review-layout">
          <section className="panel">
            <div className="panel-toolbar">
              <select
                aria-label="Filter client invoices"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                {[
                  "all",
                  "draft",
                  "unpaid",
                  "partial",
                  "overdue",
                  "paid",
                  "void",
                ].map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
              <input
                aria-label="Search client invoices"
                placeholder="Search invoices…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            {visible.map((b) => (
              <button
                className={`invoice-row ${b.id === selected?.id ? "chosen" : ""}`}
                key={b.id}
                onClick={() => action.run(() => open(b.id))}
              >
                <span className="file-icon">▧</span>
                <div className="invoice-info">
                  <b>{b.data.client.name}</b>
                  <span>
                    {b.data.number} · Due {b.data.due_date}
                  </span>
                </div>
                <div className="invoice-amount">
                  <b>{money(b.total, b.data.currency)}</b>
                  <Badge value={b.state} />
                </div>
              </button>
            ))}
            {!visible.length && <Empty>No invoices in this view</Empty>}
          </section>
          <section className="panel">
            {selected ? (
              <>
                <div className="detail-heading">
                  <div className="section-heading">
                    <p className="eyebrow">{selected.data.number}</p>
                    <Badge value={selected.state} />
                  </div>
                  <h2>{selected.data.client.name}</h2>
                  <p className="muted">
                    Due {selected.data.due_date} · {selected.data.currency}
                  </p>
                  <a
                    href={`/print/${selected.id}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Printable invoice ↗
                  </a>
                  {selected.data.synthetic && (
                    <p className="muted">Synthetic demonstration invoice</p>
                  )}
                </div>
                <div className="bill-summary">
                  {selected.data.items.map((item, i) => (
                    <div className="summary-line" key={i}>
                      <span>
                        {item.description}
                        <small>
                          {item.quantity} ×{" "}
                          {money(item.unit_price, selected.data.currency)}
                        </small>
                      </span>
                    </div>
                  ))}
                  {[
                    ["Subtotal", selected.subtotal],
                    ["Tax (manual)", selected.data.tax_amount],
                    ["Total", selected.total],
                    ["Received", selected.paid],
                    [
                      selected.status === "void" ? "Voided amount" : "Balance",
                      selected.balance,
                    ],
                  ].map(([label, value]) => (
                    <div className="summary-line" key={label}>
                      <span>{label}</span>
                      <b>{money(value, selected.data.currency)}</b>
                    </div>
                  ))}
                </div>
                <div className="decision">
                  <label>
                    Action / correction note
                    <textarea
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      maxLength={1000}
                      placeholder="Required for voiding or reversing a payment"
                    />
                  </label>
                  <div className="actions">
                    {selected.status === "draft" && (
                      <>
                        <button onClick={() => setEditing(true)}>
                          Edit draft
                        </button>
                        <button
                          className="primary"
                          disabled={action.busy || reviewer.trim().length < 2}
                          onClick={() => transition("issue")}
                        >
                          Mark issued
                        </button>
                      </>
                    )}
                    {selected.status !== "void" && (
                      <button
                        disabled={
                          action.busy ||
                          reviewer.trim().length < 2 ||
                          note.trim().length < 10
                        }
                        onClick={() => transition("void")}
                      >
                        Void invoice
                      </button>
                    )}
                  </div>
                </div>
                {selected.status === "issued" &&
                  Number(selected.balance) > 0 && (
                    <PaymentForm
                      key={selected.id}
                      bill={selected}
                      reviewer={reviewer}
                      done={changed}
                    />
                  )}
                <div className="history-section">
                  <h3>Payment records</h3>
                  {!selected.payments.length && (
                    <p className="muted">No payments recorded.</p>
                  )}
                  {selected.payments.map((p) => (
                    <div className="history-row" key={p.id}>
                      <b>
                        {money(p.amount, selected.data.currency)}{" "}
                        {p.reversed && "· reversed"}
                      </b>
                      <p>
                        {p.reference} · {p.paid_on}
                      </p>
                      {!p.reversed && (
                        <button
                          disabled={
                            action.busy ||
                            reviewer.trim().length < 2 ||
                            note.trim().length < 10
                          }
                          onClick={() =>
                            action.run(async () => {
                              await api(
                                `receivables/${selected.id}/payments/${p.id}/reverse`,
                                {
                                  version: selected.version,
                                  actor: reviewer,
                                  note,
                                },
                              );
                              await changed();
                            }, "Payment record reversed. No refund was sent.")
                          }
                        >
                          Reverse record
                        </button>
                      )}
                    </div>
                  ))}
                  <h3>Activity</h3>
                  {selected.history?.map((h, i) => (
                    <div className="history-row" key={i}>
                      <b>
                        {h.actor} · {h.action.replaceAll("_", " ")}
                      </b>
                      <p>{h.note}</p>
                      <small>{new Date(h.at).toLocaleString()}</small>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <Empty>Select an invoice to see details</Empty>
            )}
          </section>
        </div>
      )}
    </>
  );
}
