"use client";
import { FormEvent, useState } from "react";
import { api, currencies, today } from "../lib/api";
import { Bill, Client, Line } from "../lib/types";
import { Feedback, Input, useAction } from "./shared";

export default function BillEditor({
  clients,
  bill,
  reviewer,
  done,
  cancel,
}: {
  clients: Client[];
  bill?: Bill;
  reviewer: string;
  done: (bill: Bill) => Promise<void>;
  cancel: () => void;
}) {
  const original = bill?.data;
  const [clientId, setClientId] = useState(
    original?.client_id || clients[0]?.id || 0,
  );
  const [currency, setCurrency] = useState(
    original?.currency || clients[0]?.currency || "INR",
  );
  const [items, setItems] = useState<Line[]>(
    original?.items || [{ description: "", quantity: "1", unit_price: "0" }],
  );
  const action = useAction();
  const [number] = useState(
    original?.number ||
      `INV-${today().replaceAll("-", "")}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
  );
  function updateLine(index: number, field: keyof Line, value: string) {
    setItems(
      items.map((line, i) =>
        i === index ? { ...line, [field]: value } : line,
      ),
    );
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    action.run(async () => {
      const payload = {
        ...values,
        client_id: clientId,
        currency,
        items,
        actor: reviewer,
        ...(bill ? { version: bill.version } : {}),
      };
      const saved = await api<Bill>(
        bill ? `receivables/${bill.id}/edit` : "receivables",
        payload,
      );
      await done(saved);
    });
  }
  return (
    <form className="panel form-panel bill-editor" onSubmit={save}>
      <div className="section-heading">
        <h2>{bill ? "Edit draft" : "Create a client invoice"}</h2>
        <button type="button" onClick={cancel}>
          Cancel
        </button>
      </div>
      <Feedback {...action} />
      {!clients.length ? (
        <p className="error">Add a client in the Clients screen first.</p>
      ) : (
        <>
          <div className="form-grid">
            <label>
              Client
              <select
                value={clientId}
                onChange={(e) => {
                  const id = Number(e.target.value);
                  setClientId(id);
                  setCurrency(
                    clients.find((c) => c.id === id)?.currency || "INR",
                  );
                }}
              >
                {clients.map((c) => (
                  <option value={c.id} key={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <Input
              label="Invoice number"
              name="number"
              defaultValue={number}
              maxLength={50}
              required
            />
            <Input
              label="Your agency / issuer name"
              name="issuer_name"
              defaultValue={original?.issuer_name || ""}
              required
              minLength={2}
              maxLength={160}
            />
            <label>
              Currency
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
              >
                {currencies.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <Input
              label="Invoice date"
              type="date"
              name="issue_date"
              defaultValue={original?.issue_date || today()}
              required
            />
            <Input
              label="Due date"
              type="date"
              name="due_date"
              defaultValue={original?.due_date || today()}
              required
            />
          </div>
          <label>
            Your agency billing address
            <textarea
              name="issuer_address"
              defaultValue={original?.issuer_address || ""}
              maxLength={1000}
              placeholder="Required before issuing"
            />
          </label>
          <div className="section-heading">
            <h3>Services & line items</h3>
            <button
              type="button"
              disabled={items.length >= 50}
              onClick={() =>
                setItems([
                  ...items,
                  { description: "", quantity: "1", unit_price: "0" },
                ])
              }
            >
              ＋ Add line
            </button>
          </div>
          {items.map((line, index) => (
            <div className="line-editor" key={index}>
              <Input
                label={`Description ${index + 1}`}
                value={line.description}
                onChange={(e) =>
                  updateLine(index, "description", e.target.value)
                }
                required
                minLength={2}
                maxLength={300}
              />
              <Input
                label={`Quantity ${index + 1}`}
                value={line.quantity}
                type="number"
                step="0.001"
                min="0.001"
                max="100000"
                onChange={(e) => updateLine(index, "quantity", e.target.value)}
                required
              />
              <Input
                label={`Unit price ${index + 1}`}
                value={line.unit_price}
                type="number"
                step="0.01"
                min="0"
                onChange={(e) =>
                  updateLine(index, "unit_price", e.target.value)
                }
                required
              />
              <button
                type="button"
                aria-label={`Remove line ${index + 1}`}
                disabled={items.length === 1}
                onClick={() => setItems(items.filter((_, i) => i !== index))}
              >
                ×
              </button>
            </div>
          ))}
          <div className="form-grid">
            <Input
              label="Tax amount (manually verified)"
              name="tax_amount"
              type="number"
              step="0.01"
              min="0"
              defaultValue={original?.tax_amount || "0"}
              required
            />
            <div className="muted field-note">
              Totals are calculated by the server when saved. Tax eligibility
              and international tax treatment must be verified separately.
            </div>
          </div>
          <label>
            Notes / payment instructions
            <textarea
              name="notes"
              defaultValue={original?.notes || ""}
              maxLength={2000}
            />
          </label>
          <p className="muted">
            Saved by: {reviewer || "Enter your reviewer name in the top bar"}.
            Nothing is sent.
          </p>
          <button
            className="primary"
            disabled={action.busy || reviewer.trim().length < 2}
          >
            Save invoice draft
          </button>
        </>
      )}
    </form>
  );
}
