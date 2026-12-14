"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { post } from "@/lib/client";
import { COPY_BLOCKED, copyImage, proxied } from "@/lib/clientCopy";
import { DEFAULT_PIN_TEXT, parseText } from "@/lib/pinKeywords";
import MakePost from "./MakePost";
import type { PinItem, PinterestState } from "@/lib/pinterest";

const COST = 0.0035;
const fmt = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${Math.round(n / 1e3)}k` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : `${Math.round(n)}`);
const age = (iso?: string) => {
  if (!iso || isNaN(Date.parse(iso))) return "";
  const d = (Date.now() - Date.parse(iso)) / 864e5;
  return d < 1 ? "today" : d < 60 ? `${Math.round(d)}d ago` : d < 730 ? `${Math.round(d / 30)}mo ago` : `${Math.round(d / 365)}y ago`;
};
const usd = (n: number) => `$${(n * COST).toFixed(n * COST < 0.1 ? 3 : 2)}`;

const MINS = [
  { k: 1000, label: "1k+" },
  { k: 100, label: "100+" },
  { k: 0, label: "All" },
] as const;

// One mark at a time, so two quick clicks can't overwrite each other on the server.
let markQueue: Promise<unknown> = Promise.resolve();
function sendMark(pageId: string, id: string, used: boolean) {
  markQueue = markQueue.then(() => post("/api/run", { pageId, action: "pinUse", id, used })).catch(() => undefined);
  return markQueue;
}

function PinCard({ p, rank, pageId }: { p: PinItem; rank: number; pageId: string }) {
  const [used, setUsed] = useState(!!p.usedAt);
  const images = p.images?.length ? p.images : p.image ? [p.image] : [];
  const [idx, setIdx] = useState(0);
  const [note, setNote] = useState("");
  const src = images[idx] ?? "";
  const label = (p.title || p.text || "").trim();
  const search = `https://www.pinterest.com/search/pins/?q=${encodeURIComponent(label.slice(0, 80) || p.query)}`;

  function markUsed(v = true) {
    if (used === v) return;
    setUsed(v);
    sendMark(pageId, p.id, v);
  }

  async function onCopy() {
    markUsed();
    setNote("Copying…");
    try {
      await copyImage(src);
      setNote("Image copied ✓");
    } catch {
      setNote(COPY_BLOCKED);
    }
  }
  async function onCopyText() {
    markUsed();
    try {
      await navigator.clipboard.writeText([p.title, p.text].filter(Boolean).join("\n\n"));
      setNote("Text copied ✓");
    } catch {
      setNote("Could not copy the text.");
    }
  }

  return (
    <div className={`pin${used ? " used" : ""}`}>
      {src && (
        <a href={proxied(src)} target="_blank" rel="noreferrer" className="pinimg">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={label.slice(0, 120)} loading="lazy" referrerPolicy="no-referrer" />
          <span className="pinrank">#{rank}</span>
          {used && <span className="pinused">USED</span>}
          {images.length > 1 && <span className="pincount">{idx + 1}/{images.length}</span>}
        </a>
      )}
      {images.length > 1 && (
        <div className="pinrow">
          <button onClick={() => setIdx((idx + images.length - 1) % images.length)}>‹</button>
          <button onClick={() => setIdx((idx + 1) % images.length)}>›</button>
        </div>
      )}
      <div className="pinbody">
        <div>
          <b>{fmt(p.saves)}</b> saves · <b>{fmt(p.likes)}</b> likes
          {p.comments ? ` · ${fmt(p.comments)} comments` : ""}
          {p.video ? " · video" : ""}
        </div>
        {label && <div className="pintext">{label.slice(0, 220)}</div>}
        <div className="muted" style={{ fontSize: 12 }}>
          {[p.author, age(p.postedAt), p.group].filter(Boolean).join(" · ")}
        </div>
        <div className="pinrow">
          {src && <button className="primary" onClick={onCopy}>Copy image</button>}
          {src && (
            <a className="btn" href={proxied(src, true)} download onClick={() => markUsed()}>
              Download
            </a>
          )}
          {label && <button onClick={onCopyText}>Copy text</button>}
        </div>
        <MakePost pageId={pageId} kind="pin" id={p.id} />
        {note && <div className="muted" style={{ fontSize: 12 }}>{note}</div>}
        {used && (
          <div className="pinusedrow">
            <b>Used{p.usedAt ? ` ${new Date(p.usedAt).toLocaleDateString()}` : ""}</b>
            <button onClick={() => { markUsed(false); setNote(""); }}>Unmark</button>
          </div>
        )}
        <div style={{ fontSize: 13 }}>
          {p.boardUrl && <a href={p.boardUrl} target="_blank" rel="noreferrer">Board: {p.board ?? "open"}</a>}
          {p.boardUrl && " · "}
          <a href={search} target="_blank" rel="noreferrer">Find on Pinterest</a>
          {p.link && !/facebook\.com|instagram\.com/i.test(p.link) && (
            <>
              {" · "}
              <a href={p.link} target="_blank" rel="noreferrer">Source site</a>
            </>
          )}
          {p.link && /facebook\.com|instagram\.com/i.test(p.link) && (
            <>
              {" · "}
              <a href={p.link} target="_blank" rel="noreferrer">Original post</a>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** Pinterest pins for your keywords, ranked by saves + likes. */
export default function Pinterest({ pageId, data }: { pageId: string; data: PinterestState }) {
  const router = useRouter();
  const [text, setText] = useState(data.queryText);
  const [msg, setMsg] = useState(data.message ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [min, setMin] = useState(100);
  const [grp, setGrp] = useState("all");
  const [kw, setKw] = useState("all");
  const [media, setMedia] = useState<"all" | "video" | "photo">("all");
  const [usedView, setUsedView] = useState<"all" | "new" | "used">("all");
  const [editing, setEditing] = useState(false);

  const list = useMemo(() => parseText(text), [text]);
  const groups = useMemo(() => {
    const m = new Map<string, number>();
    for (const q of list) m.set(q.group, (m.get(q.group) ?? 0) + 1);
    return [...m.entries()];
  }, [list]);
  const done = useMemo(() => new Set(data.searched ?? []), [data.searched]);
  const fresh = useMemo(() => list.filter((q) => !done.has(q.query.trim().toLowerCase())), [list, done]);

  async function search(only?: string, onlyNew = false) {
    const pool = onlyNew ? fresh : list;
    const n = only !== undefined ? pool.filter((q) => q.group === only).length : pool.length;
    if (!n) return;
    if (n > 20 && !confirm(`Search ${n} keywords for about ${usd(n)}? It takes about 30 seconds per topic.`)) return;
    setBusy(onlyNew ? "__new" : only ?? "__all");
    const todo = onlyNew ? groups.filter(([g]) => fresh.some((q) => q.group === g)) : groups;
    if (only !== undefined) {
      setMsg(`Searching Pinterest for ${n} keyword${n === 1 ? "" : "s"}… (${n > 12 ? "1-3 minutes" : "10-30 seconds"})`);
      const j = await post("/api/run", { pageId, action: "pinSearch", queries: text, only });
      setMsg(j.message ?? j.error ?? "");
    } else {
      // One topic per request, so no request runs into the time limit.
      const problems: string[] = [];
      for (let i = 0; i < todo.length; i++) {
        const g = todo[i][0];
        setMsg(`Searching topic ${i + 1} of ${todo.length}: ${g || "Other"}… (about 30 seconds each, keep this page open)`);
        const j = await post("/api/run", { pageId, action: "pinSearch", queries: text, only: g, onlyNew });
        const m: string = j.message ?? j.error ?? "";
        if (j.error || /failed|not searched|cap reached/i.test(m)) problems.push(`${g || "Other"}: ${m}`);
        if (/cap reached/i.test(m)) break;
      }
      setMsg(`Done: searched ${n} ${onlyNew ? "new " : ""}keywords in ${todo.length} topics.${problems.length ? " Problems: " + problems.join(" | ") : ""}`);
    }
    setBusy(null);
    router.refresh();
  }

  async function clear() {
    if (!confirm("Clear the found pins? Pins marked as used are kept.")) return;
    setBusy("__clear");
    await post("/api/run", { pageId, action: "pinClear" });
    setMsg("");
    setBusy(null);
    router.refresh();
  }

  const itemGroups = useMemo(() => [...new Set(data.items.map((p) => p.group).filter(Boolean))] as string[], [data.items]);
  const kws = useMemo(
    () => [...new Set(data.items.filter((p) => grp === "all" || p.group === grp).map((p) => p.query))],
    [data.items, grp],
  );
  const shown = data.items.filter(
    (p) =>
      p.score >= min &&
      (grp === "all" || p.group === grp) &&
      (kw === "all" || p.query === kw) &&
      (media === "all" || (media === "video") === p.video) &&
      (usedView === "all" || (usedView === "used") === !!p.usedAt),
  );

  return (
    <>
      <div className="card">
        <h3 className="title">Search Pinterest</h3>
        <p className="muted" style={{ marginTop: 0 }}>
          {list.length} keywords in {groups.length} topics, taken from your top 100 posts of the last 5 months. Pins are
          ranked by <b>saves + likes</b>. Each keyword costs about $0.0035 (50 pins).
        </p>

        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {groups.map(([g, n]) => (
            <div key={g || "none"} style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "space-between" }}>
              <span>
                <b>{g || "Other"}</b> <span className="muted">· {n} keywords</span>
              </span>
              <button disabled={!!busy} onClick={() => search(g)} style={{ whiteSpace: "nowrap" }}>
                {busy === g ? "Searching…" : `Search (${usd(n)})`}
              </button>
            </div>
          ))}
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
          <button className="primary" disabled={!!busy || !list.length} onClick={() => search()}>
            {busy === "__all" ? "Searching…" : `Search all ${list.length} (~${usd(list.length)})`}
          </button>
          <button className="primary" disabled={!!busy || !fresh.length} onClick={() => search(undefined, true)}>
            {busy === "__new" ? "Searching…" : fresh.length ? `Search new keywords only (${fresh.length}, ~${usd(fresh.length)})` : "No new keywords"}
          </button>
          <button disabled={!!busy} onClick={() => setEditing(!editing)}>
            {editing ? "Hide keywords" : "Edit keywords"}
          </button>
          {data.items.length > 0 && (
            <button disabled={!!busy} onClick={clear}>
              Clear results
            </button>
          )}
        </div>

        {editing && (
          <>
            <p className="muted" style={{ marginBottom: 4 }}>
              One keyword per line. A line starting with # starts a new topic. Your changes are saved when you search.
            </p>
            <textarea rows={14} value={text} onChange={(e) => setText(e.target.value)} style={{ width: "100%" }} />
            {text !== DEFAULT_PIN_TEXT && (
              <button disabled={!!busy} onClick={() => setText(DEFAULT_PIN_TEXT)}>
                Reset to recommended keywords
              </button>
            )}
          </>
        )}
        {msg && <p className="muted" style={{ marginBottom: 0 }}>{msg}</p>}
      </div>

      {data.items.length > 0 && (
        <div className="card">
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
            {MINS.map((m) => (
              <button key={m.k} className={min === m.k ? "primary" : ""} onClick={() => setMin(m.k)}>
                {m.label}
              </button>
            ))}
            {(["all", "new", "used"] as const).map((m) => (
              <button key={m} className={usedView === m ? "primary" : ""} onClick={() => setUsedView(m)}>
                {m === "all" ? "New + used" : m === "new" ? "Not used" : `Used (${data.items.filter((x) => x.usedAt).length})`}
              </button>
            ))}
            {(["all", "photo", "video"] as const).map((m) => (
              <button key={m} className={media === m ? "primary" : ""} onClick={() => setMedia(m)}>
                {m === "all" ? "Photo + video" : m === "photo" ? "Photos" : "Videos"}
              </button>
            ))}
            {itemGroups.length > 0 && (
              <select value={grp} onChange={(e) => { setGrp(e.target.value); setKw("all"); }}>
                <option value="all">All topics</option>
                {itemGroups.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
            )}
            <select value={kw} onChange={(e) => setKw(e.target.value)}>
              <option value="all">All keywords</option>
              {kws.map((q) => (
                <option key={q} value={q}>{q}</option>
              ))}
            </select>
          </div>
          <p className="muted" style={{ marginTop: 0 }}>
            {shown.length} of {data.items.length} pins{data.lastAt ? ` · last search ${new Date(data.lastAt).toLocaleString()}` : ""}
          </p>
          <div className="pins">
            {shown.slice(0, 300).map((p, i) => (
              <PinCard key={p.id} p={p} rank={i + 1} pageId={pageId} />
            ))}
          </div>
          {shown.length > 300 && <p className="muted">Showing the top 300. Use the filters to see the rest.</p>}
        </div>
      )}
    </>
  );
}
