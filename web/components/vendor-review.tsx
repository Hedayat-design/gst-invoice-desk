"use client";
import { useCallback, useEffect, useState } from "react";
import { api, money } from "../lib/api";
import { Fields, VendorInvoice, VendorQueue } from "../lib/types";
import { Empty, Feedback, Heading, useAction } from "./shared";

const labels: Record<string, string> = {
  supplier_name: "Supplier",
  supplier_gstin: "Supplier GSTIN",
  invoice_number: "Invoice number",
  invoice_date: "Invoice date",
  currency: "Currency",
  taxable_value: "Taxable value",
  cgst: "CGST",
  sgst: "SGST",
  igst: "IGST",
  total: "Total",
};
const empty = () =>
  Object.fromEntries(
    Object.keys(labels).map((k) => [k, k === "currency" ? "INR" : null]),
  );
type Audit = { at: string; reviewer: string; action: string; note: string };

export default function VendorReview({ reviewer }: { reviewer: string }) {
  const [queue, setQueue] = useState<VendorQueue | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState("pending");
  const [search, setSearch] = useState("");
  const [fields, setFields] = useState<Fields>(empty);
  const [note, setNote] = useState("");
  const [history, setHistory] = useState<Audit[]>([]);
  const action = useAction();
  const current = queue?.invoices.find((i) => i.id === selected);
  const refresh = useCallback(
    async () => setQueue(await api<VendorQueue>("invoices")),
    [],
  );
  useEffect(() => {
    refresh().catch((e) => action.setError(e.message));
  }, [refresh]);
  useEffect(() => {
    if (!adding) setFields(current?.fields || empty());
    setHistory([]);
    setNote("");
  }, [current, adding]);

  async function upload(file?: File) {
    if (!file) return;
    action.run(async () => {
      const body = new FormData();
      body.append("file", file);
      const row = await api<VendorInvoice>("invoices", body);
      await refresh();
      setAdding(false);
      setSelected(row.id);
      setFilter("pending");
    }, "Extracted. Verify the fields against the source before approving.");
  }

  function decide(decision: string) {
    if (!current) return;
    action.run(
      async () => {
        await api(`invoices/${current.id}/review`, {
          action: decision,
          reviewer,
          note,
          fields,
          version: current.version,
        });
        await refresh();
      },
      decision === "save"
        ? "Draft saved. Checks have been recalculated."
        : `Invoice ${decision === "approve" ? "approved" : "rejected"}. Decision recorded.`,
    );
  }

  const rows = queue?.invoices || [];
  const visible = rows.filter(
    (i) =>
      (filter === "all" || i.status === filter) &&
      `${i.fields.supplier_name} ${i.fields.invoice_number}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  return (
    <>
      <Heading
        title="Vendor bills"
        subtitle="Extract, compare and review. Keep the final decision human."
      >
        <button
          disabled={action.busy}
          onClick={() => {
            setAdding(true);
            setSelected(null);
            setFields(empty());
          }}
        >
          ＋ Manual entry
        </button>
        <label className="upload-button">
          ＋ Upload invoice
          <input
            aria-label="Upload vendor invoice"
            type="file"
            accept=".pdf,.jpg,.jpeg,.png"
            disabled={action.busy}
            onChange={(e) => {
              upload(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
      </Heading>
      <Feedback {...action} />
      <div className="demo-banner">
        <span>✧</span>
        <div>
          <b>Indian supplier bills · INR</b>
          <p>
            AI unavailable? Use manual entry. Tax checks are review aids, not a
            filing decision.
          </p>
        </div>
        <a className="button-link" href="/api/export">
          Export approved CSV ↓
        </a>
        {queue?.demo_enabled && !rows.length && (
          <button
            onClick={() =>
              action.run(async () => {
                await api("demo", {});
                await refresh();
              })
            }
          >
            Load vendor demo
          </button>
        )}
      </div>
      <div className="review-layout">
        <section className="panel">
          <div className="panel-toolbar">
            <div className="tabs">
              {["pending", "approved", "rejected", "all"].map((f) => (
                <button
                  key={f}
                  className={filter === f ? "selected" : ""}
                  onClick={() => setFilter(f)}
                >
                  {f === "pending" ? "To review" : f}
                </button>
              ))}
            </div>
            <input
              aria-label="Search vendor invoices"
              placeholder="Search invoices…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {visible.map((i) => (
            <button
              className={`invoice-row ${i.id === selected ? "chosen" : ""}`}
              key={i.id}
              onClick={() => {
                setAdding(false);
                setSelected(i.id);
              }}
            >
              <span className="file-icon">▧</span>
              <div className="invoice-info">
                <b>{i.fields.supplier_name || "Unknown supplier"}</b>
                <span>
                  {i.fields.invoice_number || "Missing number"} ·{" "}
                  {i.fields.invoice_date || "Missing date"}
                </span>
              </div>
              <div className="invoice-amount">
                <b>
                  {i.fields.total
                    ? money(i.fields.total, i.fields.currency || "?")
                    : "—"}
                </b>
                <span className={`badge ${i.flags.length ? "warn" : "good"}`}>
                  {i.flags.length
                    ? `${i.flags.length} exceptions`
                    : "Ledger matched"}
                </span>
              </div>
            </button>
          ))}
          {!visible.length && <Empty>No invoices in this view</Empty>}
          <footer className="list-footer">
            {visible.length} invoices{" "}
            <span>{queue?.ledger_count || 0} ledger entries</span>
          </footer>
        </section>
        <section className="panel">
          {current || adding ? (
            <>
              <div className="detail-heading">
                <p className="eyebrow">
                  {adding
                    ? "MANUAL ENTRY"
                    : `INVOICE #${current?.id} · ${current?.status}`}
                </p>
                <h2>{adding ? "Enter a vendor bill" : "Review the details"}</h2>
                {current && (
                  <details>
                    <summary>View original source</summary>
                    <a
                      href={`/api/invoices/${current.id}/source`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open in a new tab ↗
                    </a>
                    <iframe
                      className="source-preview"
                      title="Original invoice"
                      src={`/api/invoices/${current.id}/source`}
                    />
                  </details>
                )}
              </div>
              {current && (
                <div className="checks">
                  <b>
                    {current.flags.length
                      ? "Review these exceptions"
                      : "Ledger checks passed"}
                  </b>
                  <ul>
                    {current.flags.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                  <small>Save draft to recalculate checks after editing.</small>
                </div>
              )}
              <div className="fields">
                {Object.entries(labels).map(([key, label]) => (
                  <label
                    key={key}
                    className={key === "supplier_name" ? "wide" : ""}
                  >
                    {label}
                    <input
                      value={fields[key] || ""}
                      disabled={
                        action.busy ||
                        (!adding && current?.status !== "pending")
                      }
                      type={key === "invoice_date" ? "date" : "text"}
                      onChange={(e) =>
                        setFields({ ...fields, [key]: e.target.value || null })
                      }
                    />
                  </label>
                ))}
              </div>
              <div className="decision">
                {adding ? (
                  <button
                    className="primary"
                    disabled={action.busy}
                    onClick={() =>
                      action.run(async () => {
                        const row = await api<VendorInvoice>(
                          "invoices/manual",
                          fields,
                        );
                        await refresh();
                        setAdding(false);
                        setSelected(row.id);
                        setFilter("pending");
                      }, "Manual invoice added to the review queue.")
                    }
                  >
                    Create review draft
                  </button>
                ) : (
                  <>
                    {current?.status === "pending" && (
                      <>
                        <label>
                          Review note
                          <textarea
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                            placeholder="Explain exceptions or a rejection"
                            maxLength={2000}
                          />
                        </label>
                        <p className="muted">
                          Reviewer:{" "}
                          {reviewer || "Enter your name in the top bar"}
                        </p>
                        <div className="actions">
                          <button
                            disabled={action.busy || reviewer.trim().length < 2}
                            onClick={() => decide("save")}
                          >
                            Save draft
                          </button>
                          <button
                            disabled={action.busy || reviewer.trim().length < 2}
                            onClick={() => decide("reject")}
                          >
                            Reject
                          </button>
                          <button
                            className="primary"
                            disabled={action.busy || reviewer.trim().length < 2}
                            onClick={() => decide("approve")}
                          >
                            Approve ✓
                          </button>
                        </div>
                      </>
                    )}
                    <button
                      className="text-button"
                      onClick={() =>
                        action.run(async () =>
                          setHistory(
                            await api<Audit[]>(`invoices/${current?.id}/audit`),
                          ),
                        )
                      }
                    >
                      Show review history
                    </button>
                    {history.map((h, i) => (
                      <div className="history-row" key={i}>
                        <b>
                          {h.reviewer} · {h.action}
                        </b>
                        <p>{h.note || "No note"}</p>
                        <small>{new Date(h.at).toLocaleString()}</small>
                      </div>
                    ))}
                  </>
                )}
              </div>
            </>
          ) : (
            <Empty>Select an invoice to review</Empty>
          )}
        </section>
      </div>
    </>
  );
}
