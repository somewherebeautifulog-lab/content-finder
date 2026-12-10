"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { post } from "@/lib/client";
import { TARGETS, draftText, type PostDraft, type Target } from "@/lib/postText";

const KEYS = Object.keys(TARGETS) as Target[];

/** Shows a written post: the prompt to copy, then what changed and when to post. */
export function DraftView({ d, pageId, onDelete }: { d: PostDraft; pageId: string; onDelete?: () => void }) {
  return d.sr ? <SrDraftView key={d.id} d={d} pageId={pageId} onDelete={onDelete} /> : <TextDraftView d={d} onDelete={onDelete} />;
}

function TextDraftView({ d, onDelete }: { d: PostDraft; onDelete?: () => void }) {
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
          {busy ? (target === "SR" ? "Writing… (about 1–2 min, then the image)" : "Writing… (about 1 min)") : draft ? `Write again for ${target}` : `Write for ${target}`}
        </button>
        <button onClick={() => setOpen(false)} disabled={busy}>
          Close
        </button>
      </div>
      {busy && <span className="spin" />}
      {err && <p className="err" style={{ margin: "6px 0" }}>{err}</p>}
      {draft && (
        <>
          <DraftView d={draft} pageId={pageId} />
          <Link className="muted" href={`/?page=${pageId}&view=posts`}>All written posts →</Link>
        </>
      )}
    </div>
  );
}

function CopyBtn({ text, label, primary }: { text: string; label: string; primary?: boolean }) {
  const [done, setDone] = useState(false);
  return (
    <button
      className={primary ? "primary" : undefined}
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? "Copied ✓" : label}
    </button>
  );
}

/** A Soundness Roots post: the stamped image, the caption and the first comment, ready to post. */
function SrDraftView({ d: first, pageId, onDelete }: { d: PostDraft; pageId: string; onDelete?: () => void }) {
  const [d, setD] = useState(first);
  const [showPrompt, setShowPrompt] = useState(false);
  const [busy, setBusy] = useState(false);
  const sr = d.sr!;
  const img = sr.image;
  const waiting = img?.state === "waiting";

  useEffect(() => {
    if (!waiting) return;
    let stop = false;
    const tick = async () => {
      const j = await post<{ draft?: PostDraft }>("/api/run", { pageId, action: "srImage", id: d.id });
      if (stop) return;
      if (j.draft) setD(j.draft);
      if (!j.draft || j.draft.sr?.image?.state === "waiting") timer = setTimeout(tick, 10_000);
    };
    let timer = setTimeout(tick, 8_000);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [waiting, pageId, d.id]);

  const src = `/api/srimg?p=${pageId}&id=${d.id}&v=${img?.v ?? 0}`;
  return (
    <div className="draft">
      <div className="row between" style={{ gap: 8, flexWrap: "wrap" }}>
        <b>
          <span className="badge">SR</span> {d.title}
        </b>
        <span className="muted" style={{ fontSize: 12 }}>
          {new Date(d.createdAt).toLocaleString()}
          {d.model ? ` · ${d.model}` : ""} · layout {d.layout}
        </span>
      </div>
      {img?.state === "done" && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="srimg" src={src} alt={d.headline} />
          {img.note && <p className="muted" style={{ margin: "4px 0" }}>{img.note}</p>}
        </>
      )}
      {waiting && (
        <p className="muted" style={{ margin: "6px 0" }}>
          <span className="spin" /> Drawing the image with Nano Banana 3 on Kie.ai… usually 1–3 minutes, sometimes longer. You can leave this page and come back.
        </p>
      )}
      {img?.state === "failed" && <p className="err" style={{ margin: "6px 0" }}>Image: {img.error}</p>}
      <div className="btns">
        {img?.state === "done" && (
          <a className="btn primary" href={`${src}&dl=1`}>
            Download image
          </a>
        )}
        <button
          disabled={busy || waiting}
          onClick={async () => {
            if (img?.state === "done" && !confirm("Make a new image? It costs Kie credits and replaces this one.")) return;
            setBusy(true);
            const j = await post<{ draft?: PostDraft }>("/api/run", { pageId, action: "srReroll", id: d.id });
            setBusy(false);
            if (j.draft) setD(j.draft);
          }}
        >
          {img?.state === "failed" ? "Try the image again" : "New image"}
        </button>
      </div>

      <b style={{ fontSize: 13 }}>Caption</b>
      <pre className="drafttext">{sr.caption}</pre>
      <div className="btns">
        <CopyBtn text={sr.caption} label="Copy caption" primary />
      </div>
      {sr.firstComment && (
        <>
          <b style={{ fontSize: 13 }}>First comment</b> <span className="muted" style={{ fontSize: 12 }}>(post it 30–60 seconds after the post)</span>
          <pre className="drafttext">{sr.firstComment}</pre>
          <div className="btns">
            <CopyBtn text={sr.firstComment} label="Copy first comment" />
          </div>
        </>
      )}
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
      <div className="btns">
        <button onClick={() => setShowPrompt(!showPrompt)}>{showPrompt ? "Hide image prompt" : "Image prompt"}</button>
        {d.source.url && (
          <a className="btn" href={d.source.url} target="_blank" rel="noreferrer">
            Original
          </a>
        )}
        {onDelete && <button onClick={onDelete}>Delete</button>}
      </div>
      {showPrompt && (
        <>
          <pre className="drafttext">{sr.prompt}</pre>
          <CopyBtn text={sr.prompt} label="Copy image prompt" />
        </>
      )}
    </div>
  );
}
