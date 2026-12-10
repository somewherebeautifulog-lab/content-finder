"use client";

import Link from "next/link";
import { useState } from "react";
import { post } from "@/lib/client";
import { TARGETS, draftText, type PostDraft, type Target } from "@/lib/postText";

const KEYS = Object.keys(TARGETS) as Target[];

/** Shows a written post: the prompt to copy, then what changed and when to post. */
export function DraftView({ d, onDelete }: { d: PostDraft; onDelete?: () => void }) {
  const [copied, setCopied] = useState(false);
  const text = draftText(d);
  return (
    <div className="draft">
      <div className="row between" style={{ gap: 8, flexWrap: "wrap" }}>
        <b>
          <span className="badge">{d.target}</span> {d.title}
        </b>
        <span className="muted" style={{ fontSize: 12 }}>
          {new Date(d.createdAt).toLocaleString()}{d.model ? ` · ${d.model}` : ""}{d.costUsd ? ` · $${d.costUsd.toFixed(3)}` : " · Kie credits"}
        </span>
      </div>
      <pre className="drafttext">{text}</pre>
      {d.similarTo && <p className="err" style={{ margin: "6px 0" }}>Close to an earlier post: {d.similarTo}</p>}
      {!!d.changes.length && (
        <>
          <b style={{ fontSize: 13 }}>What I changed</b>
          <ul className="draftlist">
            {d.changes.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
        </>
      )}
      {d.spacing && (
        <p className="muted" style={{ margin: "4px 0" }}>
          <b>When to post:</b> {d.spacing}
        </p>
      )}
      <div className="btns">
        <button
          className="primary"
          onClick={async () => {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? "Copied ✓" : "Copy post"}
        </button>
        {d.source.url && (
          <a className="btn" href={d.source.url} target="_blank" rel="noreferrer">
            Original
          </a>
        )}
        {onDelete && <button onClick={onDelete}>Delete</button>}
      </div>
    </div>
  );
}

/** "Make post" on a radar post or pin: pick the page, the AI writes the post here. */
export default function MakePost({ pageId, kind, id }: { pageId: string; kind: "radar" | "pin"; id: string }) {
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<Target>("HIM");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [draft, setDraft] = useState<PostDraft | null>(null);

  if (!open)
    return (
      <button className="primary" onClick={() => setOpen(true)}>
        Make post
      </button>
    );

  return (
    <div className="makepost">
      <div className="chips">
        {KEYS.map((k) => (
          <button key={k} className={`chip ${target === k ? "on" : ""}`} onClick={() => setTarget(k)} title={TARGETS[k]}>
            {k}
          </button>
        ))}
      </div>
      <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional note, e.g. make it funnier, 10 items" />
      <div className="btns">
        <button
          className="primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setErr("");
            const j = await post<{ draft?: PostDraft; error?: string }>("/api/run", { pageId, action: "makePost", kind, id, target, note });
            setBusy(false);
            if (j.draft) setDraft(j.draft);
            else setErr(j.error ?? "Something went wrong");
          }}
        >
          {busy ? "Writing… (about 1 min)" : draft ? `Write again for ${target}` : `Write for ${target}`}
        </button>
        <button onClick={() => setOpen(false)} disabled={busy}>
          Close
        </button>
      </div>
      {busy && <span className="spin" />}
      {err && <p className="err" style={{ margin: "6px 0" }}>{err}</p>}
      {draft && (
        <>
          <DraftView d={draft} />
          <Link className="muted" href={`/?page=${pageId}&view=posts`}>All written posts →</Link>
        </>
      )}
    </div>
  );
}
