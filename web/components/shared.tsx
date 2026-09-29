"use client";
import { InputHTMLAttributes, ReactNode, useState } from "react";

export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  async function run(work: () => Promise<void>, message = "") {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await work();
      setNotice(message);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }
  return { busy, run, error, notice, setError };
}

export function Feedback({
  error,
  notice,
  busy,
}: {
  error: string;
  notice: string;
  busy: boolean;
}) {
  return (
    <>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="notice" role="status">
          {notice}
        </div>
      )}
      {busy && (
        <p className="progress" role="status">
          Processing your request…
        </p>
      )}
    </>
  );
}

export function Input({
  label,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label>
      {label}
      <input {...props} />
    </label>
  );
}

export function Heading({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children?: ReactNode;
}) {
  return (
    <div className="heading">
      <div>
        <p className="eyebrow">AGENCY FINANCE WORKSPACE</p>
        <h1>{title}</h1>
        <p className="muted">{subtitle}</p>
      </div>
      <div className="actions">{children}</div>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="empty">
      <span>▤</span>
      <h3>{children}</h3>
    </div>
  );
}

export function Badge({ value }: { value: string }) {
  return (
    <span
      className={`badge ${["overdue", "rejected", "void"].includes(value) ? "warn" : "good"}`}
    >
      {value.replaceAll("_", " ")}
    </span>
  );
}
