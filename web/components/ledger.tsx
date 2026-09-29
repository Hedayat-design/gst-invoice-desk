"use client";
import { useCallback, useEffect, useState } from "react";
import { api, money } from "../lib/api";
import { Fields } from "../lib/types";
import { Empty, Feedback, Heading, useAction } from "./shared";

export default function Ledger() {
  const [rows, setRows] = useState<Fields[]>([]);
  const action = useAction();
  const refresh = useCallback(
    async () => setRows(await api<Fields[]>("ledger")),
    [],
  );
  useEffect(() => {
    refresh().catch((e) => action.setError(e.message));
  }, [refresh]);
  function upload(file?: File) {
    if (
      !file ||
      !window.confirm(
        "Replace the current ledger with this CSV? Existing invoice review history will remain.",
      )
    )
      return;
    action.run(async () => {
      const body = new FormData();
      body.append("file", file);
      await api("ledger", body);
      await refresh();
    }, "Ledger replaced. Vendor matches now use these rows.");
  }
  return (
    <>
      <Heading
        title="Ledger"
        subtitle="A shared CSV format for exports from your accounting platform."
      >
        <a className="button-link" href="/api/ledger/template">
          Download sample CSV ↓
        </a>
        <label className="upload-button">
          Replace ledger
          <input
            aria-label="Import ledger CSV"
            type="file"
            accept=".csv"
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
        <p>
          Export CSV from your platform, map its columns to the sample, then
          import. Dates: YYYY-MM-DD. Amounts: plain decimals. Import validates
          every row before replacing data.
        </p>
      </div>
      <section className="panel table-wrap">
        <table>
          <thead>
            <tr>
              <th>Supplier</th>
              <th>GSTIN</th>
              <th>Invoice</th>
              <th>Date</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td>{r.supplier_name}</td>
                <td>{r.supplier_gstin}</td>
                <td>{r.invoice_number}</td>
                <td>{r.invoice_date}</td>
                <td>{money(r.total || "0", r.currency || "INR")}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <Empty>No ledger imported yet</Empty>}
      </section>
    </>
  );
}
