"use client";

import { useState } from "react";
import type { Idea } from "@/lib/types";

export default function IdeaCard({ idea, pageId }: { idea: Idea; pageId: string }) {
  const [status, setStatus] = useState(idea.status);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [gone, setGone] = useState(false);

  async function decide(next: Idea["status"]) {
    setBusy(true);
    const res = await fetch("/api/ideas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pageId, ideaId: idea.id, status: next }),
    });
    setBusy(false);
    if (res.ok) {
      setStatus(next);
      if (idea.status === "new" && next !== "new") setGone(true);
    }
  }

  async function copy() {
    await navigator.clipboard.writeText(idea.caption);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  if (gone) {
    return (
      <div className="card row between">
        <span className="muted">
          {status === "used" ? "✓ Marked as used" : "Skipped"}: {idea.title}
        </span>
        <button className="small" onClick={() => { setGone(false); decide("new"); }} disabled={busy}>
          Undo
        </button>
      </div>
    );
  }

  return (
    <article className="card">
      <div className="row between">
        <h3 className="title">{idea.title}</h3>
        <span className="muted">score {idea.score.toFixed(1)}</span>
      </div>
      <div className="caption">{idea.caption}</div>
      <div className="label">Image</div>
      <div>{idea.imageIdea}</div>
      <div className="label">Why</div>
      <div className="muted">{idea.whyItWorks}</div>
      {idea.sources.length > 0 && (
        <div className="srcs">
          {idea.sources.map((s, i) => (
            <a key={i} className="src" href={s.url} target="_blank" rel="noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {s.image ? <img src={s.image} alt="" loading="lazy" referrerPolicy="no-referrer" /> : null}
              <div>
                <b>{s.platform}</b> · {s.author}
              </div>
              <div>{s.why}</div>
            </a>
          ))}
        </div>
      )}
      <div className="btns">
        {status === "new" ? (
          <>
            <button className="skip" onClick={() => decide("skipped")} disabled={busy}>Skip</button>
            <button onClick={copy}>{copied ? "Copied" : "Copy"}</button>
            <button className="use" onClick={() => decide("used")} disabled={busy}>Use</button>
          </>
        ) : (
          <>
            <button onClick={copy}>{copied ? "Copied" : "Copy caption"}</button>
            <button onClick={() => decide("new")} disabled={busy}>Move back to new</button>
          </>
        )}
      </div>
    </article>
  );
}
