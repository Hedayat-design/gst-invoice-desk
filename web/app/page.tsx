"use client";
import { FormEvent, useCallback, useEffect, useState } from "react";

type Fields = Record<string, string | null>;
type Invoice = {id: number; filename: string; fields: Fields; original: Fields; status: string; flags: string[]; created_at: string; extraction_ms: number; version: number; synthetic: boolean};
type Queue = { invoices: Invoice[]; ledger_count: number; live_extraction_ready: boolean; demo_enabled: boolean };
const labels: Record<string, string> = {supplier_name: "Supplier", supplier_gstin: "Supplier GSTIN", invoice_number: "Invoice number", invoice_date: "Invoice date", currency: "Currency (INR only)", taxable_value: "Taxable value", cgst: "CGST", sgst: "SGST", igst: "IGST", total: "Total"};
const money = (value: string | null, currency: string | null) => {
  if (value === null) return "—";
  const amount = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value));
  return currency === "INR" ? `₹${amount}` : `${currency || "Currency unknown"} ${amount}`;
};

export default function Home() {
  const [queue, setQueue] = useState<Queue | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [filter, setFilter] = useState("pending");
  const [search, setSearch] = useState("");
  const [fields, setFields] = useState<Fields>({});
  const [reviewer, setReviewer] = useState("");
  const [note, setNote] = useState("");
  const [history, setHistory] = useState<{at: string; reviewer: string; action: string; note: string}[]>([]);
  const current = queue?.invoices.find(i => i.id === selected);

  const refresh = useCallback(async () => {
    const response = await fetch("/api/invoices");
    if (response.status === 401) { setSignedIn(false); setLoading(false); return; }
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || "Could not load invoices.");
    setQueue(data); setSignedIn(true); setLoading(false);
  }, []);
  useEffect(() => { refresh().catch(e => { setError(e.message); setLoading(false); }); }, [refresh]);
  useEffect(() => { setFields(current?.fields || {}); setNote(""); setHistory([]); }, [current]);

  async function run(work: () => Promise<void>) {
    setBusy(true); setError(""); setNotice("");
    try { await work(); } catch (e) { setError(e instanceof Error ? e.message : "Request failed."); } finally { setBusy(false); }
  }
  async function post(path: string, body?: BodyInit, json = false) {
    const response = await fetch(`/api/${path}`, { method: "POST", body, headers: json ? { "Content-Type": "application/json" } : undefined });
    const result = await response.json();
    if (!response.ok) throw new Error(typeof result.detail === "string" ? result.detail : "Check the invoice fields and try again.");
    return result;
  }
  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token = new FormData(event.currentTarget).get("token");
    await run(async () => { await post("login", JSON.stringify({ token }), true); await refresh(); });
  }
  function upload(file: File | undefined, target: string) {
    if (!file) return;
    run(async () => {
      const data = new FormData(); data.append("file", file);
      const result = await post(target, data); await refresh();
      if (target === "invoices") { setSelected(result.id); setFilter("pending"); }
      setNotice(target === "ledger" ? `Imported ${result.imported} ledger rows. Matches updated.` : "Invoice extracted. Review all fields against the source before approving.");
    });
  }
  function decide(action: string) {
    if (!current) return;
    run(async () => {
      await post(`invoices/${current.id}/review`, JSON.stringify({ action, reviewer, note, version: current.version, fields }), true);
      await refresh(); setNotice(`Invoice ${action === "approve" ? "approved" : "rejected"}. Decision recorded in the audit history.`);
    });
  }

  if (loading) return <main className="login"><p>Opening GST Desk…</p></main>;
  if (!signedIn) return <main className="login"><form onSubmit={login} className="login-card"><div className="brand-mark">G</div><p className="eyebrow">FDE PORTFOLIO PROJECT 1</p><h1>A clearer close.<br/>One invoice at a time.</h1><p className="muted">Sign in to GST Desk with the workspace token from your local .env file.</p><label>Workspace token<input name="token" type="password" required autoComplete="current-password" /></label><button disabled={busy} className="primary">{busy ? "Opening…" : "Open workspace →"}</button>{error && <p role="alert" className="error">{error}</p>}<small>Synthetic agency demo · Human review required</small></form></main>;

  const invoices = queue?.invoices || [];
  const pending = invoices.filter(i => i.status === "pending");
  const visible = invoices.filter(i => (filter === "all" || i.status === filter) && `${i.fields.supplier_name} ${i.fields.invoice_number}`.toLowerCase().includes(search.toLowerCase()));
  return <div className="shell">
    <aside className="sidebar"><a className="brand" href="/"><span className="brand-mark">G</span> GST Desk<span className="brand-dot">.</span></a><div className="workspace"><span className="avatar">HW</span><div>Agency workspace<small>Purchase invoice review</small></div></div><p className="nav-label">WORKSPACE</p><button className="nav-item active" onClick={() => setFilter("pending")}><span>▤</span> Invoice inbox <b>{pending.length}</b></button><button className="nav-item" onClick={() => setFilter("approved")}><span>✓</span> Approved invoices</button><a className="nav-item" href="/api/export"><span>↓</span> Export approved CSV</a><div className="sidebar-bottom"><div className="scope"><b>Made for the human in the loop.</b><p>AI reads the invoice. Rules compare the ledger. You make the decision.</p></div><button className="text-button" onClick={() => run(async () => { await post("logout"); setSignedIn(false); setQueue(null); setSelected(null); })}>Sign out ↗</button></div></aside>
    <main className="main"><header className="topbar"><span>Workspace <span className="slash">/</span> Invoice inbox</span><span className="pilot">● &nbsp; Pilot workspace</span></header><section className="content"><div className="heading"><div><p className="eyebrow">LESS CHASING. MORE CLARITY.</p><h1>Invoice inbox</h1><p className="muted">From messy documents to a reviewed ledger.</p></div><label className={`upload-button ${busy ? "disabled" : ""}`}>＋ Upload invoice<input type="file" accept=".pdf,.jpg,.jpeg,.png" disabled={busy} onChange={e => { upload(e.target.files?.[0], "invoices"); e.target.value = ""; }} /></label></div>
    <div className="demo-banner"><span className="demo-icon">✧</span><div><b>{invoices.some(i => i.synthetic) ? "You're exploring a synthetic agency workspace" : "Your review workspace"}</b><p>Indian vendor invoices · INR only · No GST filing or automatic posting</p></div>{queue?.demo_enabled && !invoices.length && <button disabled={busy} onClick={() => run(async () => { await post("demo"); await refresh(); setNotice("Four synthetic invoices loaded. No AI API calls were made."); })}>Load sample workspace →</button>}</div>
    {error && <div className="error" role="alert">{error}</div>}{notice && <div className="notice" role="status">{notice}</div>}{busy && <p className="progress" role="status">Working… Invoice extraction can take up to 90 seconds.</p>}
    <div className="stats"><article><span>Awaiting review</span><strong>{pending.length.toString().padStart(2, "0")}</strong><small>Ready for a human decision</small></article><article><span>Needs attention</span><strong className="amber">{pending.filter(i => i.flags.length).length.toString().padStart(2, "0")}</strong><small>Missing fields or ledger exceptions</small></article><article><span>Approved</span><strong className="green">{invoices.filter(i => i.status === "approved").length.toString().padStart(2, "0")}</strong><small>Available in your CSV export</small></article><article><span>Ledger entries</span><strong>{(queue?.ledger_count || 0).toString().padStart(2, "0")}</strong><label className="inline-upload">Replace ledger CSV ↗<input type="file" accept=".csv" disabled={busy} onChange={e => { upload(e.target.files?.[0], "ledger"); e.target.value = ""; }} /></label></article></div>
    <div className="review-layout"><section className="inbox panel"><div className="panel-toolbar"><div className="tabs">{["pending", "approved", "rejected", "all"].map(f => <button key={f} className={filter === f ? "selected" : ""} onClick={() => setFilter(f)}>{f === "pending" ? "To review" : f[0].toUpperCase() + f.slice(1)}</button>)}</div><input aria-label="Search invoices" placeholder="Search invoices…" value={search} onChange={e => setSearch(e.target.value)} /></div><div className="list-label"><span>INVOICE / SUPPLIER</span><span>AMOUNT / CHECKS</span></div>{visible.length ? visible.map(i => <button key={i.id} className={`invoice-row ${selected === i.id ? "chosen" : ""}`} onClick={() => setSelected(i.id)}><span className="file-icon">▧</span><div className="invoice-info"><b>{i.fields.supplier_name || "Unknown supplier"}</b><span>{i.fields.invoice_number || "Missing number"} <i>·</i> {i.fields.invoice_date || "Missing date"}</span></div><div className="invoice-amount"><b>{money(i.fields.total, i.fields.currency)}</b><span className={`badge ${i.flags.length ? "warn" : "good"}`}>{i.flags.length ? `${i.flags.length} checks to review` : "Ledger matched"}</span></div></button>) : <div className="empty"><span>▤</span><h3>{invoices.length ? "Nothing here just yet" : "Your first invoice starts here"}</h3><p>{invoices.length ? "Try another filter or search." : "Load the sample workspace or upload an invoice to begin."}</p></div>}<footer className="list-footer">{visible.length} invoices shown <span>Every approval is recorded</span></footer></section>
    <section className="detail panel">{current ? <><div className="detail-heading"><p className="eyebrow">INVOICE #{current.id} · {current.status.toUpperCase()}</p><h2>Review the details</h2><a href={`/api/invoices/${current.id}/source`} target="_blank" rel="noreferrer">Open {current.synthetic ? "synthetic source" : "original document"} ↗</a></div><div className="checks"><b>{current.flags.length ? "Before you approve" : "Ledger checks passed"}</b>{current.flags.length ? <ul>{current.flags.map(f => <li key={f}>{f}</li>)}</ul> : <p>Confirm every extracted field against the original invoice.</p>}<small>Checks reflect saved values; edits are checked again on submission.</small></div><div className="fields">{Object.keys(labels).map(k => <label key={k} className={k === "supplier_name" || k === "supplier_gstin" ? "wide" : ""}>{labels[k]}<input disabled={current.status !== "pending" || busy} type={k === "invoice_date" ? "date" : "text"} inputMode={["taxable_value", "cgst", "sgst", "igst", "total"].includes(k) ? "decimal" : "text"} value={fields[k] ?? ""} onChange={e => setFields({...fields, [k]: e.target.value || null})} /></label>)}</div>{current.status === "pending" ? <div className="decision"><label>Your name<input value={reviewer} onChange={e => setReviewer(e.target.value)} placeholder="Reviewer name" maxLength={100} /></label><label>Review note<textarea value={note} onChange={e => setNote(e.target.value)} placeholder="Explain exceptions, corrections or rejection…" maxLength={2000} /></label><div className="decision-actions"><button disabled={busy || reviewer.trim().length < 2} onClick={() => decide("reject")}>Reject</button><button className="primary" disabled={busy || reviewer.trim().length < 2} onClick={() => decide("approve")}>Approve invoice ✓</button></div></div> : <div className="decision"><button onClick={() => run(async () => { const r = await fetch(`/api/invoices/${current.id}/audit`); if (!r.ok) throw new Error("Could not load review history."); setHistory(await r.json()); })}>Show review history</button>{history.map((h, n) => <p key={n}><b>{h.reviewer} · {h.action}</b><br/>{h.note || "No note"}<br/><small>{new Date(h.at).toLocaleString()}</small></p>)}</div>}</> : <div className="empty detail-empty"><span>↗</span><h3>A second pair of eyes</h3><p>Select an invoice to compare its fields, resolve exceptions, and record your decision.</p><div className="workflow"><span>01 &nbsp; Extract</span><span>02 &nbsp; Match</span><span>03 &nbsp; Review</span></div></div>}</section></div>
    <footer className="page-footer"><span>GST Desk <i>·</i> FDE Portfolio Project 1</span><span>{queue?.live_extraction_ready ? "OpenRouter configured · Free-only routing" : "Demo ready · Add OpenRouter key for real extraction"}</span></footer></section></main></div>;
}
