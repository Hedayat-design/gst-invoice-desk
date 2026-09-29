"use client";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { api, currencies } from "../lib/api";
import { Client } from "../lib/types";
import { Empty, Feedback, Heading, Input, useAction } from "./shared";

export default function Clients() {
  const [clients, setClients] = useState<Client[]>([]);
  const [search, setSearch] = useState("");
  const action = useAction();
  const refresh = useCallback(
    async () => setClients(await api<Client[]>("clients")),
    [],
  );
  useEffect(() => {
    refresh().catch((e) => action.setError(e.message));
  }, [refresh]);

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    action.run(async () => {
      await api("clients", values);
      form.reset();
      await refresh();
    }, "Client added. You can now create an invoice for them.");
  }

  return (
    <>
      <Heading
        title="Your clients"
        subtitle="Domestic and international clients, in one place."
      />
      <Feedback {...action} />
      <div className="review-layout">
        <section className="panel">
          <div className="panel-toolbar">
            <h2>Client directory</h2>
            <input
              aria-label="Search clients"
              placeholder="Search clients…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {clients
            .filter((c) => c.name.toLowerCase().includes(search.toLowerCase()))
            .map((c) => (
              <article className="directory-row" key={c.id}>
                <span className="avatar">
                  {c.name.slice(0, 2).toUpperCase()}
                </span>
                <div>
                  <b>{c.name}</b>
                  <p>{c.email || "No email provided"}</p>
                  <small>{c.address || "No address provided"}</small>
                </div>
                <span className="badge good">{c.currency}</span>
              </article>
            ))}
          {!clients.length && <Empty>Add your first client</Empty>}
        </section>
        <form className="panel form-panel" onSubmit={create}>
          <h2>Add a client</h2>
          <Input
            label="Client or company name"
            name="name"
            minLength={2}
            maxLength={160}
            required
          />
          <Input
            label="Email (optional)"
            name="email"
            type="email"
            maxLength={200}
          />
          <label>
            Billing address
            <textarea
              name="address"
              maxLength={1000}
              placeholder="Required before issuing an invoice"
            />
          </label>
          <label>
            Default currency
            <select name="currency">
              {currencies.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <button className="primary" disabled={action.busy}>
            Save client
          </button>
          <small>
            Client details are copied into invoice drafts. Nothing is emailed
            automatically.
          </small>
        </form>
      </div>
    </>
  );
}
