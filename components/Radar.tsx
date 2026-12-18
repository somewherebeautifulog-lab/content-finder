"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { post } from "@/lib/client";
import { COPY_BLOCKED, copyImage, proxied } from "@/lib/clientCopy";
import MakePost from "./MakePost";
import type { Radar as RadarData, RadarPost } from "@/lib/radar";
import { MY_NICHE, NICHE_PAGES } from "@/lib/niches";

const fmt = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${Math.round(n / 1e3)}k` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : `${Math.round(n)}`);
const grade = (t: number) => (t >= 10 ? "A+" : t >= 4 ? "A" : t >= 2 ? "B" : t >= 0.8 ? "C" : "");
const age = (iso: string) => {
  const h = (Date.now() - Date.parse(iso)) / 36e5;
  return h < 1 ? "just now" : h < 24 ? `${Math.round(h)}h ago` : `${Math.round(h / 24)}d ago`;
};
const short = (u: string) => u.replace(/^https?:\/\/(www\.)?facebook\.com\//i, "");

const GRADES = [
  { k: "A", label: "4×+ (A, A+)", min: 4 },
  { k: "B", label: "2×+", min: 2 },
  { k: "all", label: "All", min: 0 },
] as const;
const WINDOWS = [
  { k: 1, label: "24 h" },
  { k: 3, label: "3 days" },
  { k: 7, label: "7 days" },
  { k: 0, label: "Saved best" },
] as const;

/** Parses a CSV file (quoted fields may hold commas, quotes and new lines). */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let f = "";
  let q = false;
  const t = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"' && t[i + 1] === '"') (f += '"'), i++;
      else if (c === '"') q = false;
      else f += c;
    } else if (c === '"') q = true;
    else if (c === ",") row.push(f), (f = "");
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      row.push(f), rows.push(row), (row = []), (f = "");
    } else f += c;
  }
  if (f || row.length) row.push(f), rows.push(row);
  return rows.filter((r) => r.some((x) => x.trim()));
}

/** Content Radar export rows -> posts to import (only posts at 1× their page's usual or more). */
function fileRows(text: string) {
  const [head, ...rows] = parseCsv(text);
  const col = (name: string) => head.findIndex((h) => h.trim().toLowerCase().startsWith(name.toLowerCase()));
  const c = {
    link: col("Post link"), page: col("Page"), pageUrl: col("Page link"), format: col("Format"), at: col("Published"),
    times: col("Times its Page"), usual: col("Page's usual"), rea: col("Reactions"), com: col("Comments"), sh: col("Shares"),
    text: col("Caption"), img: col("Picture link"), id: col("Post id"),
  };
  if (c.link < 0 || c.pageUrl < 0 || c.times < 0) return null;
  return rows
    .map((r) => ({
      id: (r[c.id] || r[c.link] || "").split("_").pop()?.replace(/\/+$/, "").split("/").pop() ?? "",
      url: r[c.link],
      pageUrl: r[c.pageUrl],
      pageName: r[c.page],
      video: /reel|video/i.test(r[c.format] ?? ""),
      postedAt: (r[c.at] ?? "").replace(" ", "T") + "Z",
      times: Number(r[c.times]) || 0,
      usual: Number(r[c.usual]) || 0,
      reactions: Number(r[c.rea]) || 0,
      comments: Number(r[c.com]) || 0,
      shares: Number(r[c.sh]) || 0,
      text: (r[c.text] ?? "").slice(0, 800),
      image: r[c.img] || undefined,
    }))
    .filter((x) => x.id && x.times >= 1);
}

// One mark at a time, so two quick clicks can't overwrite each other on the server.
let markQueue: Promise<unknown> = Promise.resolve();
function sendMark(pageId: string, id: string, used: boolean) {
  markQueue = markQueue.then(() => post("/api/run", { pageId, action: "radarUse", id, used })).catch(() => undefined);
  return markQueue;
}

/** One viral post: copy/download marks it as used (red), like the Pinterest pins. */
function RadarRow({ p, pageId, usual, usedAt }: { p: RadarPost; pageId: string; usual: number; usedAt?: string }) {
  const [used, setUsed] = useState(!!usedAt);
  const [note, setNote] = useState("");
  const [more, setMore] = useState(false);
  const text = p.text || "";

  function markUsed(v = true) {
    if (used === v) return;
    setUsed(v);
    sendMark(pageId, p.id, v);
  }
  async function onCopyImage() {
    if (!p.image) return;
    markUsed();
    setNote("Copying…");
    try {
      await copyImage(p.image);
      setNote("Image copied ✓");
    } catch {
      setNote(COPY_BLOCKED);
    }
  }
  async function onCopyText() {
    markUsed();
    try {
      await navigator.clipboard.writeText(text);
      setNote("Text copied ✓");
    } catch {
      setNote("Could not copy the text.");
    }
  }

  return (
    <tr className={used ? "usedrow" : ""}>
      <td style={{ width: 96, verticalAlign: "top" }}>
        {p.image && (
          <a href={proxied(p.image)} target="_blank" rel="noreferrer" style={{ position: "relative", display: "block" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="thumb big" src={p.image} alt="" loading="lazy" referrerPolicy="no-referrer" />
            {used && <span className="usedstamp">USED</span>}
          </a>
        )}
        {!p.image && used && <span className="usedstamp static">USED</span>}
      </td>
      <td style={{ verticalAlign: "top" }}>
        <div>
          <span className={`grade g${grade(p.times).replace("+", "p")}`}>{grade(p.times) || "–"}</span> <b>×{p.times}</b>{" "}
          <span className="muted">its usual</span> · <b>{p.pageName || short(p.pageUrl)}</b>
          {p.video && <span className="muted"> · video</span>}
        </div>
        <div style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
          {more || text.length <= 160 ? text || "(no text)" : `${text.slice(0, 160)}…`}
          {text.length > 160 && (
            <button className="linkbtn" onClick={() => setMore(!more)}>{more ? " less" : " more"}</button>
          )}
        </div>
        <div className="muted">
          {fmt(p.inter)} interactions (usual {fmt(usual)}) · {fmt(p.shares)} shares · {fmt(p.reactions)} reactions ·{" "}
          {fmt(p.comments)} comments{p.views ? ` · ${fmt(p.views)} views` : ""} · {age(p.postedAt)}
        </div>
        <div className="pinrow" style={{ marginTop: 6 }}>
          {p.image && <button className="primary" onClick={onCopyImage}>Copy image</button>}
          {p.image && (
            <a className="btn" href={proxied(p.image, true)} download onClick={() => markUsed()}>
              Download
            </a>
          )}
          {text && <button onClick={onCopyText}>Copy text</button>}
          <a className="btn" href={p.url} target="_blank" rel="noreferrer">Open post</a>
          {!used && <button onClick={() => markUsed()}>Mark used</button>}
        </div>
        <MakePost pageId={pageId} kind="radar" id={p.id} />
        {note && <div className="muted" style={{ fontSize: 12 }}>{note}</div>}
        {used && (
          <div className="pinusedrow">
            <b>Used{usedAt ? ` ${new Date(usedAt).toLocaleDateString()}` : ""}</b>
            <button onClick={() => { markUsed(false); setNote(""); }}>Unmark</button>
          </div>
        )}
      </td>
    </tr>
  );
}

/** The viral radar: watched pages, their posts graded against each page's usual. */
export default function Radar({ pageId, radar }: { pageId: string; radar: RadarData }) {
  const router = useRouter();
  const [msg, setMsg] = useState(radar.message ?? "");
  const [busy, setBusy] = useState(false);
  const [min, setMin] = useState(2);
  const [days, setDays] = useState(3);
  const [video, setVideo] = useState<"all" | "video" | "photo">("all");
  const [usedView, setUsedView] = useState<"all" | "new" | "used">("all");
  const [url, setUrl] = useState("");
  const [sort, setSort] = useState<"times" | "shares" | "inter">("times");
  const [niche, setNiche] = useState<string>("all");
  const inFlight = useRef(false);
  const working = !!radar.job;

  /** Imports posts from Content Radar export files, one file per request (no read, no cost). */
  async function importFiles(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    const out: string[] = [];
    for (const f of Array.from(files)) {
      const rows = fileRows(await f.text());
      if (!rows) {
        out.push(`${f.name}: not a Content Radar export`);
        continue;
      }
      const j = await post("/api/run", { pageId, action: "radarImport", rows });
      out.push(`${f.name.replace(/\.csv$/i, "")}: ${j.message ?? j.error ?? "?"}`);
    }
    setMsg(out.join(" · "));
    setBusy(false);
    router.refresh();
  }

  async function act(action: string, extra: object = {}) {
    setBusy(true);
    const j = await post("/api/run", { pageId, action, ...extra });
    if (j.message || j.error) setMsg(j.message ?? j.error ?? "");
    setBusy(false);
    router.refresh();
  }

  useEffect(() => {
    if (!working) return;
    const tick = async () => {
      if (inFlight.current) return;
      inFlight.current = true;
      const j = await post("/api/run", { pageId, action: "radarStep" });
      if (j.message) setMsg(j.message);
      inFlight.current = false;
      router.refresh();
    };
    tick();
    const t = setInterval(tick, 15000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [working]);

  // Niche tabs: "My page" (pages like yours) plus each niche that has pages.
  const nicheOf = new Map(radar.watch.map((w) => [w.url, w.niche ?? MY_NICHE]));
  const nicheOfPost = (p: RadarPost) => nicheOf.get(p.pageUrl) ?? MY_NICHE;
  const niches = [MY_NICHE, ...Object.keys(NICHE_PAGES)];
  const missingNiches = Object.keys(NICHE_PAGES).filter((n) => !radar.watch.some((w) => w.niche === n));
  const off = new Set(radar.nicheOff ?? []);
  const inNiche = (p: RadarPost) => niche === "all" || nicheOfPost(p) === niche;
  const pagesShown = radar.watch.filter((w) => niche === "all" || (w.niche ?? MY_NICHE) === niche);

  // "Saved best" (days 0): the top 200 posts ever seen, older ones included.
  const saved = days === 0;
  const since = saved ? 0 : Date.now() - days * 864e5;
  const shown: RadarPost[] = (saved ? (radar.best ?? []) : radar.posts).filter(
    (p) =>
      inNiche(p) &&
      p.times >= min &&
      Date.parse(p.postedAt) >= since &&
      (video === "all" || (video === "video") === p.video) &&
      (usedView === "all" || (usedView === "used") === !!radar.used?.[p.id]),
  );
  shown.sort((a, b) => (sort === "shares" ? b.shares - a.shares : sort === "inter" ? b.inter - a.inter : b.times - a.times));
  const usedCount = radar.posts.filter((p) => radar.used?.[p.id]).length;
  const usual = new Map(radar.watch.map((w) => [w.url, w.usual]));

  return (
    <>
      <div className="card">
        <h3 className="title">Viral radar</h3>
        <p className="muted" style={{ marginTop: 0 }}>
          Posts from pages like yours and from pages in other niches (pick a niche tab below), each compared with <b>its own page&apos;s usual</b> (median reactions + comments +
          shares of its last 30 posts). 2× = twice what that page normally gets. It reads every page once a day by itself.
        </p>
        <div className="btns">
          {!radar.watch.some((w) => w.addedBy === "you") && (
            <button className="primary" disabled={busy || working} onClick={() => act("radarStarter")}>
              Add recommended pages
            </button>
          )}
          {missingNiches.length > 0 && (
            <button className="primary" disabled={busy || working} onClick={() => act("radarNiches")} title="First read about $2-4, then about $0.40-0.70 a day for all niches">
              Add pages for {missingNiches.length} niches ({missingNiches.join(", ")})
            </button>
          )}
          <button disabled={busy || working} onClick={() => act("radarFind")}>
            Find more pages (~$0.30)
          </button>
          <button className={radar.watch.length ? "primary" : ""} disabled={busy || working || !radar.watch.length} onClick={() => act("radarScan")}>
            Read pages now
          </button>
          <label className="btn" style={busy || working ? { opacity: 0.5 } : undefined} title="Content Radar export files (.csv): their posts of pages on your radar are added, free">
            Import posts from files (free)
            <input
              type="file"
              accept=".csv,text/csv"
              multiple
              hidden
              disabled={busy || working}
              onChange={(e) => {
                importFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
        </div>
        {(working || msg) && (
          <p className="muted" style={{ marginBottom: 0 }}>
            {working && <span className="spin" />} {msg}
            {working && " · keep this page open, it updates every 15 seconds"}
          </p>
        )}
        {radar.lastScanAt && !working && <p className="muted" style={{ marginBottom: 0 }}>Last read {new Date(radar.lastScanAt).toLocaleString()}</p>}
      </div>

      {!!radar.watch.some((w) => w.addedBy === "auto") && (
        <div className="card">
          <b>{radar.watch.filter((w) => w.addedBy === "auto").length} pages were added automatically</b> by the old search, many of them foreign
          and off-topic.{" "}
          <button className="primary small" disabled={busy || working} onClick={() => act("radarClearAuto")}>
            Remove them all
          </button>
        </div>
      )}

      {!!radar.suggested?.length && (
        <div className="card">
          <h3 className="title">Suggested pages ({radar.suggested.length})</h3>
          <p className="muted" style={{ marginTop: 0 }}>
            US pages whose English posts on your topics got 1,000+ interactions in the last 2 weeks. Each click searches 12 new
            topics plus the best viral posts of the pages you added (pages posting the same content are in your niche), so you get
            new pages. Pages found under several of your topics are first: they are the most like you. Tap No to
            never see a page again. Nothing is added until you tap Add.
          </p>
          <table>
            <tbody>
              {radar.suggested.map((g) => (
                <tr key={g.url}>
                  <td>
                    <a href={g.url} target="_blank" rel="noreferrer">{g.name || short(g.url)}</a>
                    <div className="muted">
                      {(g.hits ?? 1) > 1 && <b>Found in {g.hits} of your topics · </b>}
                      {fmt(g.inter)} interactions · “{g.text.slice(0, 90)}”
                      {g.topics?.length ? <> · {g.topics.join(", ")}</> : null}
                    </div>
                  </td>
                  <td style={{ width: 96, whiteSpace: "nowrap" }}>
                    <button className="small" disabled={busy} onClick={() => act("radarAdd", { url: g.url })}>
                      Add
                    </button>{" "}
                    <button className="small" disabled={busy} onClick={() => act("radarDismiss", { url: g.url })} title="Never suggest this page again">
                      No
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <button className="small" disabled={busy} onClick={() => act("radarDismiss")}>
            No to all of these
          </button>
        </div>
      )}

      <div className="card">
        {(
          <div className="chips" style={{ marginBottom: 6 }}>
            <span className="muted">Niche:</span>
            {["all", ...niches].map((n) => (
              <button key={n} className={`chip ${niche === n ? "on" : ""}`} onClick={() => setNiche(n)}>
                {n === "all" ? "All niches" : n}
                {n !== "all" && off.has(n) ? " (off)" : ""}
              </button>
            ))}
          </div>
        )}
        {niche !== "all" && !pagesShown.length && (
          <p style={{ margin: "0 0 6px" }}>
            No pages in {niche} yet.{" "}
            <button className="primary small" disabled={busy || working} onClick={() => act("radarNiches")}>
              Add the niche pages
            </button>{" "}
            <span className="muted">then press “Read pages now”.</span>
          </p>
        )}
        {niche !== "all" && !!pagesShown.length && (
          <p className="muted" style={{ margin: "0 0 6px" }}>
            {pagesShown.length} pages in {niche} ·{" "}
            {off.has(niche) ? "not read now (saves money); its posts stay" : "read every day"}{" "}
            <button className="small" disabled={busy || working} onClick={() => act("radarNicheOn", { target: niche, used: off.has(niche) })}>
              {off.has(niche) ? "Turn reading on" : "Turn reading off"}
            </button>
          </p>
        )}
        <div className="chips" style={{ marginBottom: 6 }}>
          {GRADES.map((g) => (
            <button key={g.k} className={`chip ${min === g.min ? "on" : ""}`} onClick={() => setMin(g.min)}>
              {g.label}
            </button>
          ))}
        </div>
        <div className="chips" style={{ marginBottom: 6 }}>
          {WINDOWS.map((w) => (
            <button key={w.k} className={`chip ${days === w.k ? "on" : ""}`} onClick={() => setDays(w.k)}>
              {w.k === 0 ? `${w.label} (${radar.best?.length ?? 0})` : w.label}
            </button>
          ))}
          {(["all", "photo", "video"] as const).map((v) => (
            <button key={v} className={`chip ${video === v ? "on" : ""}`} onClick={() => setVideo(v)}>
              {v === "all" ? "All types" : v === "photo" ? "Photos & text" : "Videos & reels"}
            </button>
          ))}
          {(["all", "new", "used"] as const).map((v) => (
            <button key={v} className={`chip ${usedView === v ? "on" : ""}`} onClick={() => setUsedView(v)}>
              {v === "all" ? "New + used" : v === "new" ? "Not used" : `Used (${usedCount})`}
            </button>
          ))}
        </div>
        <div className="chips" style={{ marginBottom: 6 }}>
          <span className="muted">Best first by:</span>
          {(["times", "shares", "inter"] as const).map((v) => (
            <button key={v} className={`chip ${sort === v ? "on" : ""}`} onClick={() => setSort(v)}>
              {v === "times" ? "× its page's usual" : v === "shares" ? "Most shares" : "Most interactions"}
            </button>
          ))}
          <span className="muted">· {shown.length} posts</span>
        </div>
        {shown.length ? (
          <table>
            <tbody>
              {shown.map((p) => (
                <RadarRow key={p.id} p={p} pageId={pageId} usual={usual.get(p.pageUrl) ?? 0} usedAt={radar.used?.[p.id]} />
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted" style={{ margin: 0 }}>
            {saved
              ? "No saved posts yet: the best posts (2× or more) are saved here after each read."
              : radar.posts.length ? "Nothing at this level in this time window. Try “2×+” or “7 days”." : "No posts yet."}
          </p>
        )}
      </div>

      <details className="card">
        <summary>
          <b>
            Pages on your radar ({niche === "all" ? radar.watch.length : `${pagesShown.length} in ${niche}`})
          </b>
        </summary>
        <p className="muted">Remove any that don&apos;t fit. Add pages you know: paste one or many links (one per line).</p>
        <div className="row" style={{ gap: 6, marginBottom: 8 }}>
          <textarea value={url} onChange={(e) => setUrl(e.target.value)} placeholder="facebook.com/somepage" rows={2} style={{ flex: 1 }} />
          <button
            className="small"
            disabled={!url.trim() || busy}
            onClick={async () => {
              await act("radarAdd", { url });
              setUrl("");
            }}
          >
            Add
          </button>
        </div>
        <table>
          <tbody>
            {pagesShown.map((w) => (
              <tr key={w.url}>
                <td>
                  <a href={w.url} target="_blank" rel="noreferrer">{w.name || short(w.url)}</a>
                  <div className="muted">
                    {w.usual ? `usual ${fmt(w.usual)} interactions` : w.seen.length ? "learning its usual…" : "not read yet"}
                    {w.cover &&
                      (w.cover.cut
                        ? ` · ${w.cover.posts} posts, only back to ${new Date(w.cover.back ?? Date.now()).toLocaleDateString()} (read limit)`
                        : ` · ${w.cover.posts} posts in 7 days, all read ✓`)}
                    {w.error && ` · couldn't read: ${w.error}`}
                    {w.niche ? ` · ${w.niche}` : w.addedBy === "you" ? " · added by you" : ""}
                  </div>
                </td>
                <td style={{ width: 40 }}>
                  <button className="small" disabled={busy} onClick={() => act("radarRemove", { url: w.url })} title="Remove">
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}
