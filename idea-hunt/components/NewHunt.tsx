"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** One-click niches: topic plus their main subreddits (you can still edit both). */
const NICHES: { topic: string; subs: string; humor?: boolean }[] = [
  // Crochet humor: the big communities where the funny, relatable posts get the most upvotes.
  { topic: "crochet", subs: "crochet, YarnAddicts, Brochet, knitting, CrochetHelp", humor: true },
  { topic: "gardening", subs: "gardening, vegetablegardening, houseplants, permaculture, IndoorGarden" },
  { topic: "farming", subs: "farming, homestead, BackYardChickens, agriculture, smallfarm" },
];

export default function NewHunt() {
  const router = useRouter();
  const [topic, setTopic] = useState("");
  const [subs, setSubs] = useState("");
  const [reddit, setReddit] = useState(true);
  const [apps, setApps] = useState(true);
  const [humor, setHumor] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function start(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    const res = await fetch("/api/hunt", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create", topic, subreddits: subs, reddit, apps, mode: humor ? "humor" : "ideas" }),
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
      <div className="btns" style={{ marginBottom: 8 }}>
        {NICHES.map((n) => (
          <button
            type="button"
            key={n.topic}
            className={topic === n.topic ? "primary" : ""}
            onClick={() => {
              setTopic(n.topic);
              setSubs(n.subs);
              setHumor(!!n.humor);
            }}
          >
            {n.topic[0].toUpperCase() + n.topic.slice(1)}
            {n.humor ? " humor 😂" : ""}
          </button>
        ))}
      </div>
      <label htmlFor="topic">Topic</label>
      <input id="topic" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. budgeting, meal planning, invoicing" required maxLength={80} />
      <label htmlFor="subs">Subreddits (recommended, up to 8)</label>
      <input id="subs" value={subs} onChange={(e) => setSubs(e.target.value)} placeholder="e.g. personalfinance, budget, ynab" />
      <p className="muted">
        With subreddits: reads only their top posts of the last 12 months. Without: searches all of Reddit for your topic (can bring unrelated posts).
        The topic is also used to find the apps.
      </p>
      <label className="check">
        <input type="checkbox" checked={humor} onChange={(e) => setHumor(e.target.checked)} /> <b>Humor mode:</b> funny posts, running jokes and T-shirt / quote lines (no app ideas)
      </label>
      {!humor && (
      <>
      <label className="check">
        <input type="checkbox" checked={reddit} onChange={(e) => setReddit(e.target.checked)} /> Reddit posts and comments
      </label>
      <label className="check">
        <input type="checkbox" checked={apps} onChange={(e) => setApps(e.target.checked)} /> 1–3★ reviews of the top apps
      </label>
      </>
      )}
      {err && <p className="err">{err}</p>}
      <div className="btns">
        <button className="primary" disabled={busy || !topic.trim()}>
          {busy ? "Starting…" : "Start hunt (about $0.03)"}
        </button>
      </div>
    </form>
  );
}
