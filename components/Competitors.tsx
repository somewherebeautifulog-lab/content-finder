"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { post } from "@/lib/client";
import type { PageSuggestion } from "@/lib/sources";

const short = (u: string) => u.replace(/^https?:\/\/(www\.)?facebook\.com\//i, "");
const fmt = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(0)}k` : `${n}`);

/** Add / remove competitor pages and keywords; find competitor pages by keyword. */
export default function Competitors(props: { pageId: string; competitors: string[]; keywords: string[]; suggested: string[] }) {
  const router = useRouter();
  const [comp, setComp] = useState("");
  const [kw, setKw] = useState("");
  const [q, setQ] = useState(props.suggested[0] ?? props.keywords[0] ?? "");
  const [found, setFound] = useState<PageSuggestion[] | null>(null);
  const [finding, setFinding] = useState(false);
  const [err, setErr] = useState("");

  async function edit(body: object) {
    await post("/api/page", { pageId: props.pageId, ...body });
    router.refresh();
  }
  async function find() {
    setFinding(true);
    setErr("");
    const j = await post<{ pages: PageSuggestion[]; error?: string }>("/api/run", { pageId: props.pageId, action: "findPages", query: q });
    setFound(j.pages ?? []);
    if (j.error) setErr(j.error);
    setFinding(false);
  }
  const have = new Set(props.competitors.map((c) => short(c).toLowerCase()));
  const newSuggested = props.suggested.filter((s) => !props.keywords.some((k) => k.toLowerCase() === s.toLowerCase()));

  return (
    <>
      <div className="card">
        <h3 className="title">Competitor pages ({props.competitors.length})</h3>
        <p className="muted" style={{ marginTop: 0 }}>Their latest 20 posts are checked for what gets shared most.</p>
        {props.competitors.map((c) => (
          <div key={c} className="row between line">
            <a href={c.startsWith("http") ? c : `https://www.facebook.com/${c}`} target="_blank" rel="noreferrer">{short(c)}</a>
            <button className="small skip" onClick={() => edit({ removeCompetitor: c })}>Remove</button>
          </div>
        ))}
        <div className="row" style={{ marginTop: 10 }}>
          <input value={comp} onChange={(e) => setComp(e.target.value)} placeholder="facebook.com/page or page name" />
          <button className="small primary" disabled={!comp.trim()} onClick={() => { edit({ addCompetitor: comp }); setComp(""); }}>Add</button>
        </div>

        <label>Find competitor pages</label>
        <div className="row">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="topic, e.g. home decor" />
          <button className="small" disabled={!q.trim() || finding} onClick={find}>{finding ? "Searching…" : "Search"}</button>
        </div>
        {err && <p className="err">{err}</p>}
        {found && found.length === 0 && !err && <p className="muted">No pages found.</p>}
        {found?.map((p) => (
          <div key={p.url} className="row between line">
            <div>
              <a href={p.url} target="_blank" rel="noreferrer">{p.name}</a>
              <div className="muted">{fmt(p.likes)} likes{p.category ? ` · ${p.category}` : ""}</div>
            </div>
            {have.has(short(p.url).toLowerCase()) ? (
              <span className="muted">added</span>
            ) : (
              <button className="small use" onClick={() => edit({ addCompetitor: p.url })}>Add</button>
            )}
          </div>
        ))}
      </div>

      <div className="card">
        <h3 className="title">Keywords ({props.keywords.length})</h3>
        <p className="muted" style={{ marginTop: 0 }}>Used to search Facebook, Pinterest, Instagram, Reddit and X.</p>
        <div className="chips">
          {props.keywords.map((k) => (
            <span key={k} className="chip">
              {k} <button className="x" onClick={() => edit({ removeKeyword: k })} aria-label={`remove ${k}`}>×</button>
            </span>
          ))}
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <input value={kw} onChange={(e) => setKw(e.target.value)} placeholder="add a keyword" />
          <button className="small primary" disabled={!kw.trim()} onClick={() => { edit({ addKeyword: kw }); setKw(""); }}>Add</button>
        </div>
        {newSuggested.length > 0 && (
          <>
            <label>Suggested from your analysis (tap to add)</label>
            <div className="chips">
              {newSuggested.map((k) => (
                <button key={k} className="chip add" onClick={() => edit({ addKeyword: k })}>+ {k}</button>
              ))}
            </div>
          </>
        )}
      </div>
    </>
  );
}
