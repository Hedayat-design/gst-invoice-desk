"use client";
import { useEffect, useState } from "react";
import { api, money } from "../lib/api";
import { Receivables, VendorQueue } from "../lib/types";
import { Badge, Feedback, Heading, useAction } from "./shared";

export default function Overview({
  navigate,
}: {
  navigate: (screen: string) => void;
}) {
  const [vendors, setVendors] = useState<VendorQueue | null>(null);
  const [billing, setBilling] = useState<Receivables | null>(null);
  const action = useAction();
  useEffect(() => {
    action.run(async () => {
      const [v, b] = await Promise.all([
        api<VendorQueue>("invoices"),
        api<Receivables>("receivables"),
      ]);
      setVendors(v);
      setBilling(b);
    });
  }, []);
  const pending = vendors?.invoices.filter((i) => i.status === "pending") || [];
  const overdue = billing?.invoices.filter((i) => i.overdue) || [];
  return (
    <>
      <Heading
        title="Your finance overview"
        subtitle="What needs a decision, and what needs collecting."
      />
      <Feedback {...action} />
      <div className="stats">
        <article>
          <span>Vendor reviews</span>
          <strong>{pending.length}</strong>
          <button className="text-button" onClick={() => navigate("vendors")}>
            Open review queue →
          </button>
        </article>
        <article>
          <span>Vendor exceptions</span>
          <strong className="amber">
            {pending.filter((i) => i.flags.length).length}
          </strong>
          <small>Pending invoices with checks</small>
        </article>
        <article>
          <span>Client invoices</span>
          <strong>
            {billing?.invoices.filter((i) => i.status !== "void").length || 0}
          </strong>
          <button className="text-button" onClick={() => navigate("billing")}>
            Manage invoices →
          </button>
        </article>
        <article>
          <span>Overdue invoices</span>
          <strong className="amber">{overdue.length}</strong>
          <small>Issued, unpaid, past due date</small>
        </article>
      </div>
      <h2>Outstanding by currency</h2>
      <div className="currency-cards">
        {Object.entries(billing?.outstanding || {}).map(
          ([currency, balance]) => (
            <article className="panel" key={currency}>
              <small>{currency} receivables</small>
              <strong>{money(balance, currency)}</strong>
            </article>
          ),
        )}
        {!Object.keys(billing?.outstanding || {}).length && (
          <p className="muted">
            Issue a client invoice to start tracking balances.
          </p>
        )}
      </div>
      <div className="review-layout">
        <section className="panel form-panel">
          <h2>Needs attention</h2>
          {overdue.map((i) => (
            <button
              className="attention-row"
              key={i.id}
              onClick={() => navigate("billing")}
            >
              <span>
                {i.data.client.name}
                <small>
                  {i.data.number} · Due {i.data.due_date}
                </small>
              </span>
              <b>{money(i.balance, i.data.currency)}</b>
              <Badge value="overdue" />
            </button>
          ))}
          {!overdue.length && (
            <p className="muted">No overdue client invoices.</p>
          )}
        </section>
        <section className="panel form-panel">
          <h2>One workspace, two workflows</h2>
          <p>Vendor bills: read, compare, review and export.</p>
          <p>
            Client invoices: draft, issue, record receipts and track balances.
          </p>
          <small>
            Balances stay in their original currencies. Payment records are
            manual; they are not bank confirmations. Nothing is sent
            automatically.
          </small>
        </section>
      </div>
    </>
  );
}
