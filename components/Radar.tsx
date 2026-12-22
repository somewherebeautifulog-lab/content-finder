"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { post } from "@/lib/client";
import { COPY_BLOCKED, copyImage, postImage } from "@/lib/clientCopy";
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
  { k: 0, label: "Older viral" },
] as const;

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
  // Picture: Facebook's link first (fast); if it's missing or expired, the app takes it from the post; else none.
  const fb = /facebook\.com\//i.test(p.url);
  const [img, setImg] = useState<"direct" | "post" | "none">(p.image ? "direct" : fb ? "post" : "none");
  const hasImg = img !== "none";

  function markUsed(v = true) {
    if (used === v) return;
    setUsed(v);
    sendMark(pageId, p.id, v);
  }
  async function onCopyImage() {
    if (!hasImg) return;
    markUsed();
    setNote("Copying…");
    try {
      await copyImage(postImage(p));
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
        {hasImg && (
          <a href={postImage(p)} target="_blank" rel="noreferrer" style={{ position: "relative", display: "block" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              className="thumb big"
              src={img === "direct" ? p.image : postImage(p)}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setImg(img === "direct" && fb ? "post" : "none")}
            />
            {used && <span className="usedstamp">USED</span>}
          </a>
        )}
        {!hasImg && used && <span className="usedstamp static">USED</span>}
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
          {hasImg && <button className="primary" onClick={onCopyImage}>Copy image</button>}
          {hasImg && (
            <a className="btn" href={postImage(p, true)} download onClick={() => markUsed()}>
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
  const [addTo, setAddTo] = useState<string>(MY_NICHE);
  const [old, setOld] = useState<{ key: string; posts: RadarPost[] } | null>(null);
  const [showN, setShowN] = useState(100);
  const inFlight = useRef(false);
  const working = !!radar.job;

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
      try {
        const j = await post("/api/run", { pageId, action: "radarStep" });
        if (j.message || j.error) setMsg(j.message ?? `Still working (last check: ${j.error})`);
      } catch {
        // network hiccup: the next check in 15 s tries again
      } finally {
        inFlight.current = false;
      }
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
  const inNiche = (p: RadarPost) => niche === "all" || (p.niche ?? nicheOfPost(p)) === niche;
  const pagesShown = radar.watch.filter((w) => niche === "all" || (w.niche ?? MY_NICHE) === niche);

  // "Older viral" (days 0): up to 1,000 best posts of each niche, kept until better ones replace them.
  // Loaded only when opened (they are many).
  const saved = days === 0;
  const oldKey = `${niche}|${radar.oldSig ?? ""}`;
  useEffect(() => {
    if (!saved || old?.key === oldKey) return;
    let gone = false;
    post<{ posts?: RadarPost[] }>("/api/run", { pageId, action: "radarOld", target: niche }).then((j) => {
      if (!gone) setOld({ key: oldKey, posts: j.posts ?? [] });
    });
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved, oldKey]);
  useEffect(() => setShowN(100), [niche, days, min, video, usedView, sort]);
  const oldCount = niche === "all" ? Object.values(radar.oldCounts ?? {}).reduce((a, b) => a + b, 0) : (radar.oldCounts?.[niche] ?? 0);
  const since = saved ? 0 : Date.now() - days * 864e5;
  const shown: RadarPost[] = (saved ? (old?.key === oldKey ? old.posts : []) : radar.posts).filter(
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
          Posts from pages like yours (read every day by itself) and from pages in other niches (pick a niche tab below and read it when you want), each compared with <b>its own page&apos;s usual</b> (median reactions + comments +
          shares of its last 30 posts). 2× = twice what that page normally gets.
        </p>
        <div className="btns">
          {!radar.watch.some((w) => w.addedBy === "you") && (
            <button className="primary" disabled={busy || working} onClick={() => act("radarStarter")}>
              Add recommended pages
            </button>
          )}
          <button disabled={busy || working} onClick={() => act("radarFind")}>
            Find more pages (~$0.30)
          </button>
          <button className={radar.watch.length ? "primary" : ""} disabled={busy || working || !radar.watch.length} onClick={() => act("radarScan")}>
            Read my page&apos;s radar now
          </button>
        </div>
        {(working || msg) && (
          <p className="muted" style={{ marginBottom: 0 }}>
            {working && <span className="spin" />} {msg}
            {working && " · keep this page open, it updates every 15 seconds"}
            {working && (
              <>
                {" "}
                <button className="small" disabled={busy} onClick={() => act("radarStop")}>
                  Stop reading (keep what it found)
                </button>
              </>
            )}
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
              <button
                key={n}
                className={`chip ${niche === n ? "on" : ""}`}
                onClick={() => {
                  setNiche(n);
                  if (n !== "all") setAddTo(n);
                }}
              >
                {n === "all" ? "All niches" : n}
              </button>
            ))}
          </div>
        )}
        {niche !== "all" && (
          <p className="muted" style={{ margin: "0 0 6px" }}>
            {pagesShown.length} pages in {niche} ·{" "}
            {niche === MY_NICHE
              ? "read every day by itself"
              : radar.nicheReadAt?.[niche]
                ? `last read ${new Date(radar.nicheReadAt[niche]).toLocaleString()}`
                : "not read yet"}
            {niche !== MY_NICHE && !!pagesShown.length && (
              <>
                {" "}
                <button
                  className="primary small"
                  disabled={busy || working}
                  onClick={() => act("radarScan", { target: niche })}
                  title="About $0.05 a page the first time, then about $0.01-0.02 a page"
                >
                  Read {niche} now
                </button>
              </>
            )}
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
              {w.k === 0 ? `${w.label} (${oldCount})` : w.label}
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
              {shown.slice(0, showN).map((p) => (
                <RadarRow key={p.id} p={p} pageId={pageId} usual={usual.get(p.pageUrl) ?? 0} usedAt={radar.used?.[p.id]} />
              ))}
            </tbody>
          </table>
        ) : null}
        {shown.length > showN ? (
          <button className="small" style={{ marginTop: 8 }} onClick={() => setShowN((n) => n + 100)}>
            Show 100 more ({shown.length - showN} left)
          </button>
        ) : null}
        {shown.length ? null : (
          <p className="muted" style={{ margin: 0 }}>
            {saved
              ? old?.key !== oldKey
                ? "Loading older viral posts…"
                : "No older viral posts here yet: the best posts (2× or more) are kept here after each read."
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
        <p className="muted">Remove any that don&apos;t fit. Add pages you know: paste one or many links (one per line) and pick their niche.</p>
        <div className="row" style={{ gap: 6, marginBottom: 8 }}>
          <textarea value={url} onChange={(e) => setUrl(e.target.value)} placeholder="facebook.com/somepage" rows={2} style={{ flex: 1 }} />
          <select value={addTo} onChange={(e) => setAddTo(e.target.value)} style={{ maxWidth: 170 }}>
            {niches.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          <button
            className="small"
            disabled={!url.trim() || busy}
            onClick={async () => {
              await act("radarAdd", { url, target: addTo });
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
