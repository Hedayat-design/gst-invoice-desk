"use client";
import { FormEvent, useEffect, useState } from "react";
import { api } from "../lib/api";
import { Settings as SettingsData } from "../lib/types";
import Billing from "../components/billing";
import Clients from "../components/clients";
import Ledger from "../components/ledger";
import Overview from "../components/overview";
import Settings from "../components/settings";
import VendorReview from "../components/vendor-review";
import { Feedback, Input, useAction } from "../components/shared";

const screens = {
  overview: "Overview",
  vendors: "Vendor bills",
  clients: "Clients",
  billing: "Client invoices",
  ledger: "Ledger",
  settings: "Connections",
};

export default function Home() {
  const [settings, setSettings] = useState<SettingsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [screen, setScreen] = useState("overview");
  const [reviewer, setReviewer] = useState("");
  const action = useAction();
  useEffect(() => {
    setReviewer(localStorage.getItem("gst-reviewer") || "");
    api<SettingsData>("settings")
      .then(setSettings)
      .catch((e) => {
        if (!e.message.includes("Sign in")) action.setError(e.message);
      })
      .finally(() => setLoading(false));
  }, []);
  function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token = new FormData(event.currentTarget).get("token");
    action.run(async () => {
      await api("login", { token });
      setSettings(await api<SettingsData>("settings"));
    });
  }
  if (loading)
    return (
      <main className="login">
        <p>Opening your workspace…</p>
      </main>
    );
  if (!settings)
    return (
      <main className="login">
        <form className="login-card" onSubmit={login}>
          <div className="brand-mark">G</div>
          <p className="eyebrow">FDE PORTFOLIO PROJECT 1</p>
          <h1>
            Less admin.
            <br />
            More creative work.
          </h1>
          <p className="muted">
            Vendor reviews, client invoices and payment tracking for your
            agency.
          </p>
          <Input
            label="Workspace token"
            name="token"
            type="password"
            autoComplete="current-password"
            required
          />
          <button className="primary" disabled={action.busy}>
            Open workspace →
          </button>
          <Feedback {...action} />
          <small>Use APP_TOKEN from your local .env file.</small>
        </form>
      </main>
    );
  return (
    <div className="shell">
      <aside className="sidebar">
        <a className="brand" href="/">
          <span className="brand-mark">G</span> GST Desk
          <span className="brand-dot">.</span>
        </a>
        <div className="workspace">
          <span className="avatar">HW</span>
          <div>
            Agency workspace<small>Finance & operations</small>
          </div>
        </div>
        <p className="nav-label">WORKSPACE</p>
        {Object.entries(screens).map(([id, label]) => (
          <button
            key={id}
            className={`nav-item ${screen === id ? "active" : ""}`}
            onClick={() => setScreen(id)}
          >
            {label}
          </button>
        ))}
        <div className="sidebar-bottom">
          <div className="scope">
            <b>Clear records. Human decisions.</b>
            <p>
              AI helps with intake. Your team stays in control of approvals and
              payment records.
            </p>
          </div>
          <button
            className="text-button"
            onClick={() =>
              action.run(async () => {
                await api("logout", {});
                setSettings(null);
              })
            }
          >
            Sign out ↗
          </button>
        </div>
      </aside>
      <main className="main">
        <header className="topbar">
          <span>Workspace / {screens[screen as keyof typeof screens]}</span>
          <Input
            label="Reviewer name"
            value={reviewer}
            maxLength={100}
            onChange={(e) => {
              setReviewer(e.target.value);
              localStorage.setItem("gst-reviewer", e.target.value);
            }}
          />
        </header>
        <nav className="mobile-nav">
          <select
            aria-label="Workspace screen"
            value={screen}
            onChange={(e) => setScreen(e.target.value)}
          >
            {Object.entries(screens).map(([id, label]) => (
              <option value={id} key={id}>
                {label}
              </option>
            ))}
          </select>
          <button
            onClick={() =>
              action.run(async () => {
                await api("logout", {});
                setSettings(null);
              })
            }
          >
            Sign out
          </button>
        </nav>
        <section className="content">
          <Feedback {...action} />
          {screen === "overview" && <Overview navigate={setScreen} />}
          {screen === "vendors" && <VendorReview reviewer={reviewer} />}
          {screen === "clients" && <Clients />}
          {screen === "billing" && (
            <Billing reviewer={reviewer} demoEnabled={settings.demo_enabled} />
          )}
          {screen === "ledger" && <Ledger />}
          {screen === "settings" && <Settings initial={settings} />}
          <footer className="page-footer">
            <span>GST Desk · FDE Portfolio Project 1</span>
            <span>Local pilot · Shared workspace access</span>
          </footer>
        </section>
      </main>
    </div>
  );
}
