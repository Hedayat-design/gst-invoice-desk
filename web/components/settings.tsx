"use client";
import { useState } from "react";
import { api } from "../lib/api";
import { Settings as SettingsData } from "../lib/types";
import { Feedback, Heading, useAction } from "./shared";

export default function Settings({ initial }: { initial: SettingsData }) {
  const [settings, setSettings] = useState(initial);
  const action = useAction();
  const rows = [
    ["Database", settings.database],
    ["OpenRouter model", settings.model],
    [
      "API key",
      settings.key_configured
        ? "Configured — live success is not guaranteed"
        : "Not configured",
    ],
    ["Model cost policy", "Free models only; no paid fallback"],
    [
      "Langfuse tracing",
      settings.tracing_configured ? "Configured" : "Not configured (optional)",
    ],
    ["Excel / accounting platform", "CSV import and export available"],
    ["WhatsApp, email, bank sync", "Not connected"],
    [
      "Access control",
      "Shared workspace token; reviewer names are self-reported",
    ],
  ];
  return (
    <>
      <Heading
        title="Connections & status"
        subtitle="See what is connected without exposing credentials."
      >
        <button
          onClick={() =>
            action.run(
              async () => setSettings(await api<SettingsData>("settings")),
              "Connection configuration refreshed.",
            )
          }
        >
          Refresh status
        </button>
      </Heading>
      <Feedback {...action} />
      <section className="panel form-panel">
        {rows.map(([label, value]) => (
          <div className="setting-row" key={label}>
            <b>{label}</b>
            <span>{value}</span>
          </div>
        ))}
      </section>
      <div className="demo-banner">
        <p>
          Manage secrets in the local .env file, then restart the servers. If
          the free AI provider is rate limited, use manual vendor entry. Client
          billing and payment tracking work without AI.
        </p>
      </div>
    </>
  );
}
