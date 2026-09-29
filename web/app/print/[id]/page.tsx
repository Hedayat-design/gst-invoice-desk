"use client";
import { use, useEffect, useState } from "react";
import { api, money } from "../../../lib/api";
import { Bill } from "../../../lib/types";

export default function PrintInvoice({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [bill, setBill] = useState<Bill | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api<Bill>(`receivables/${id}`)
      .then(setBill)
      .catch((e) => setError(e.message));
  }, [id]);
  if (error)
    return (
      <main className="print-sheet">
        <p role="alert">{error}</p>
        <a href="/">Open workspace to sign in</a>
      </main>
    );
  if (!bill) return <main className="print-sheet">Loading invoice…</main>;
  const data = bill.data;
  return (
    <main className="print-sheet">
      <div className="print-controls">
        <a href="/">← Workspace</a>
        <button onClick={() => window.print()}>Print / Save as PDF</button>
      </div>
      <header className="print-heading">
        <div>
          <h1>{data.issuer_name}</h1>
          <p className="preserve-lines">{data.issuer_address}</p>
        </div>
        <div>
          <h2>INVOICE</h2>
          <b>{data.number}</b>
          <p>{bill.status.toUpperCase()}</p>
        </div>
      </header>
      {data.synthetic && (
        <div className="demo-banner">
          SYNTHETIC DEMO — NOT A REAL TAX INVOICE
        </div>
      )}
      <div className="print-parties">
        <section>
          <p className="eyebrow">BILL TO</p>
          <h2>{data.client.name}</h2>
          <p className="preserve-lines">{data.client.address}</p>
          <p>{data.client.email}</p>
        </section>
        <section>
          <p>Invoice date: {data.issue_date}</p>
          <p>Due date: {data.due_date}</p>
          <p>Currency: {data.currency}</p>
        </section>
      </div>
      <table>
        <thead>
          <tr>
            <th>Description</th>
            <th>Quantity</th>
            <th>Unit price</th>
          </tr>
        </thead>
        <tbody>
          {data.items.map((item, index) => (
            <tr key={index}>
              <td>{item.description}</td>
              <td>{item.quantity}</td>
              <td>{money(item.unit_price, data.currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="print-totals">
        {[
          ["Subtotal", bill.subtotal],
          ["Tax (manual)", data.tax_amount],
          ["Total", bill.total],
          ["Received", bill.paid],
          [
            bill.status === "void" ? "Voided amount" : "Balance due",
            bill.balance,
          ],
        ].map(([label, value]) => (
          <div className="summary-line" key={label}>
            <span>{label}</span>
            <b>{money(value, data.currency)}</b>
          </div>
        ))}
      </div>
      {data.notes && (
        <section>
          <h3>Notes & payment instructions</h3>
          <p className="preserve-lines">{data.notes}</p>
        </section>
      )}
      <footer className="print-footer">
        Prepared in GST Desk. Verify tax treatment and required invoice
        particulars with your accountant before sending.
      </footer>
    </main>
  );
}
