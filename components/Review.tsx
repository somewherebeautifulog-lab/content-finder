"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { post } from "@/lib/client";
import type { Candidate } from "@/lib/types";

/** Found posts grouped by topic; untick what you don't want ideas from. */
export default function Review({ pageId, candidates, ideasPerDay }: { pageId: string; candidates: Candidate[]; ideasPerDay: number }) {
  const router = useRouter();
  const [cands, setCands] = useState(candidates);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const topics = [...new Set(cands.map((c) => c.topic))]
    .map((t) => {
      const items = cands.filter((c) => c.topic === t);
      return { t, items, on: items.filter((c) => c.selected).length, best: Math.max(...items.map((c) => c.score ?? 0)) };
    })
    .sort((a, b) => b.best - a.best);
  const selected = cands.filter((c) => c.selected).length;

  function set(pred: (c: Candidate) => boolean, v: boolean, body: object) {
    setCands(cands.map((c) => (pred(c) ? { ...c, selected: v } : c)));
    post("/api/candidates", { pageId, selected: v, ...body });
  }

  async function write() {
    if (!confirm(`Write up to ${ideasPerDay} ideas from ${selected} posts? This uses AI credit.`)) return;
    setBusy(true);
    setMsg("Writing ideas… this can take 2-4 minutes.");
    const j = await post("/api/run", { pageId, action: "write" });
    setMsg(j.message ?? j.error ?? "");
    setBusy(false);
    router.refresh();
  }

  return (
    <>
      <p className="muted">
        {cands.length} posts in {topics.length} topics, best first. Untick posts or whole topics you don&apos;t want ideas from.
      </p>
      {topics.map(({ t, items, on }) => (
        <div key={t} className="card">
          <div className="row between">
            <label className="check" style={{ margin: 0, flex: 1 }}>
              <input type="checkbox" checked={on === items.length} ref={(el) => { if (el) el.indeterminate = on > 0 && on < items.length; }}
                onChange={(e) => set((c) => c.topic === t, e.target.checked, { topic: t })} />
              <b>{t.replace(/^https?:\/\/(www\.)?facebook\.com\//i, "")}</b>
            </label>
            <button className="small" onClick={() => setOpen(open === t ? null : t)}>
              {on}/{items.length} {open === t ? "▲" : "▼"}
            </button>
          </div>
          <div className="srcs">
            {(open === t ? [] : items.slice(0, 6)).map((c) => (
              <a key={c.key} className={`src ${c.selected ? "" : "off"}`} href={c.url} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {c.image ? <img src={c.image} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <div className="noimg">{c.text.slice(0, 80)}</div>}
                <div>{c.why}</div>
              </a>
            ))}
          </div>
          {open === t &&
            items.map((c) => (
              <div key={c.key} className={`row line ${c.selected ? "" : "off"}`} style={{ alignItems: "flex-start" }}>
                <input type="checkbox" style={{ width: "auto", marginTop: 4 }} checked={c.selected}
                  onChange={(e) => set((x) => x.key === c.key, e.target.checked, { keys: [c.key] })} />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {c.image && <img className="thumb" src={c.image} alt="" loading="lazy" referrerPolicy="no-referrer" />}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <a href={c.url} target="_blank" rel="noreferrer">{(c.text || "(image only)").slice(0, 140)}</a>
                  <div className="muted">
                    {c.platform}{c.author ? ` · ${c.author}` : ""} · {c.why}
                  </div>
                </div>
              </div>
            ))}
        </div>
      ))}
      <div className="sticky">
        <button className="primary" style={{ width: "100%" }} disabled={busy || !selected} onClick={write}>
          {busy ? "Writing…" : `Write ${ideasPerDay} ideas from ${selected} selected posts`}
        </button>
        {msg && <p className="muted" style={{ margin: "6px 0 0" }}>{msg}</p>}
      </div>
    </>
  );
}
