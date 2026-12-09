"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { SOURCE_LABELS, type AppConfig, type PageConfig, type Reasoning, type SourceKey } from "@/lib/types";

type Draft = Omit<PageConfig, "competitors" | "keywords"> & { competitors: string; keywords: string };

const toDraft = (p: PageConfig): Draft => ({ ...p, competitors: p.competitors.join("\n"), keywords: p.keywords.join("\n") });

export default function SettingsForm({ initial }: { initial: AppConfig }) {
  const router = useRouter();
  const [cap, setCap] = useState(String(initial.monthlyCapUsd));
  const [model, setModel] = useState(initial.aiModel);
  const [reasoning, setReasoning] = useState<Reasoning>(initial.aiReasoning);
  const [pages, setPages] = useState<Draft[]>(initial.pages.map(toDraft));
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const set = (i: number, patch: Partial<Draft>) => setPages((ps) => ps.map((p, j) => (j === i ? { ...p, ...patch } : p)));

  async function send(extra: object = {}) {
    setBusy(true);
    setMsg("Saving…");
    const res = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ monthlyCapUsd: Number(cap), aiModel: model, aiReasoning: reasoning, pages, ...extra }),
    });
    setBusy(false);
    if (!res.ok) return setMsg("Could not save");
    const cfg = (await res.json()) as AppConfig;
    setPages(cfg.pages.map(toDraft));
    setMsg("Saved ✓");
    router.refresh();
  }

  return (
    <>
      <div className="card">
        <h3 className="title">General</h3>
        <div className="grid2">
          <div>
            <label>Monthly spending cap ($)</label>
            <input inputMode="decimal" value={cap} onChange={(e) => setCap(e.target.value)} />
          </div>
          <div>
            <label>AI model</label>
            <input value={model} onChange={(e) => setModel(e.target.value)} />
          </div>
        </div>
        <label>AI reasoning</label>
        <select value={reasoning} onChange={(e) => setReasoning(e.target.value as Reasoning)}>
          {["low", "medium", "high", "xhigh", "max"].map((r) => (
            <option key={r} value={r}>{r}</option>
          ))}
        </select>
        <p className="muted">The cap covers Monid searches + AI writing. A run that would go over it is skipped.</p>
      </div>

      {pages.map((p, i) => (
        <div className="card" key={p.id}>
          <div className="row between">
            <h3 className="title">{p.name || "Page"}</h3>
            <button
              className="small skip"
              disabled={busy}
              onClick={() => confirm(`Remove "${p.name}"? Its ideas stay stored.`) && send({ removePageId: p.id })}
            >
              Remove
            </button>
          </div>
          <label>Name (tab title)</label>
          <input value={p.name} onChange={(e) => set(i, { name: e.target.value })} />
          <label>Your Facebook page URL</label>
          <input placeholder="https://www.facebook.com/yourpage" value={p.url} onChange={(e) => set(i, { url: e.target.value })} />
          <div className="grid2">
            <div>
              <label>Images you post / day</label>
              <input inputMode="numeric" value={p.postsPerDay} onChange={(e) => set(i, { postsPerDay: Number(e.target.value) })} />
            </div>
            <div>
              <label>New ideas / day</label>
              <input inputMode="numeric" value={p.ideasPerDay} onChange={(e) => set(i, { ideasPerDay: Number(e.target.value) })} />
            </div>
          </div>
          <div className="grid2">
            <div>
              <label>Posts per search round</label>
              <input inputMode="numeric" value={p.searchSize} onChange={(e) => set(i, { searchSize: Number(e.target.value) })} />
            </div>
            <div>
              <label>After the morning search</label>
              <select value={p.autoWrite ? "1" : "0"} onChange={(e) => set(i, { autoWrite: e.target.value === "1" })}>
                <option value="0">Let me review first</option>
                <option value="1">Write ideas automatically</option>
              </select>
            </div>
          </div>
          <label>Competitor Facebook pages (one URL or handle per line)</label>
          <textarea value={p.competitors} onChange={(e) => set(i, { competitors: e.target.value })} />
          <label>Keywords (one per line)</label>
          <textarea value={p.keywords} onChange={(e) => set(i, { keywords: e.target.value })} />
          <label>About the page / voice (optional)</label>
          <textarea
            placeholder="Audience, tone, topics to avoid…"
            value={p.voiceNotes}
            onChange={(e) => set(i, { voiceNotes: e.target.value })}
          />
          <label>Where to search</label>
          {(Object.keys(SOURCE_LABELS) as SourceKey[]).map((k) => (
            <label className="check" key={k}>
              <input
                type="checkbox"
                checked={p.sources[k]}
                onChange={(e) => set(i, { sources: { ...p.sources, [k]: e.target.checked } })}
              />
              {SOURCE_LABELS[k]}
            </label>
          ))}
        </div>
      ))}

      <div className="btns" style={{ marginBottom: 12 }}>
        <button disabled={busy} onClick={() => send({ addPage: true })}>+ Add page</button>
        <button className="primary" disabled={busy} onClick={() => send()}>Save</button>
      </div>
      {msg && <p className="muted">{msg}</p>}
    </>
  );
}
