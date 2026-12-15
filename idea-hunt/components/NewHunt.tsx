"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function NewHunt() {
  const router = useRouter();
  const [topic, setTopic] = useState("");
  const [subs, setSubs] = useState("");
  const [reddit, setReddit] = useState(true);
  const [apps, setApps] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function start(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    const res = await fetch("/api/hunt", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create", topic, subreddits: subs, reddit, apps }),
    });
    const j = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
    if (j.id) router.push(`/hunt/${j.id}`);
    else {
      setErr(j.error ?? `Error ${res.status}`);
      setBusy(false);
    }
  }

  return (
    <form className="card" onSubmit={start}>
      <h3 className="title">New hunt</h3>
      <label htmlFor="topic">Topic</label>
      <input id="topic" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. budgeting, meal planning, invoicing" required maxLength={80} />
      <label htmlFor="subs">Subreddits (optional)</label>
      <input id="subs" value={subs} onChange={(e) => setSubs(e.target.value)} placeholder="e.g. personalfinance, budget, ynab" />
      <label className="check">
        <input type="checkbox" checked={reddit} onChange={(e) => setReddit(e.target.checked)} /> Reddit posts and comments
      </label>
      <label className="check">
        <input type="checkbox" checked={apps} onChange={(e) => setApps(e.target.checked)} /> 1–3★ reviews of the top apps
      </label>
      {err && <p className="err">{err}</p>}
      <div className="btns">
        <button className="primary" disabled={busy || !topic.trim()}>
          {busy ? "Starting…" : "Start hunt (about $0.05 data + $0.10–0.30 Claude)"}
        </button>
      </div>
    </form>
  );
}
