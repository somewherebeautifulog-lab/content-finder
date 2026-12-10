"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { post } from "@/lib/client";
import { DEFAULT_PIN_TEXT, parseText } from "@/lib/pinKeywords";
import type { PinterestState } from "@/lib/pinterest";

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
  const [editing, setEditing] = useState(false);

  const list = useMemo(() => parseText(text), [text]);
  const groups = useMemo(() => {
    const m = new Map<string, number>();
    for (const q of list) m.set(q.group, (m.get(q.group) ?? 0) + 1);
    return [...m.entries()];
  }, [list]);

  async function search(only?: string) {
    const n = only !== undefined ? list.filter((q) => q.group === only).length : list.length;
    if (!n) return;
    if (n > 20 && !confirm(`Search ${n} keywords for about ${usd(n)}? It can take 1-3 minutes.`)) return;
    setBusy(only ?? "__all");
    setMsg(`Searching Pinterest for ${n} keyword${n === 1 ? "" : "s"}… (${n > 12 ? "1-3 minutes" : "10-30 seconds"})`);
    const j = await post("/api/run", { pageId, action: "pinSearch", queries: text, only });
    setMsg(j.message ?? j.error ?? "");
    setBusy(null);
    router.refresh();
  }

  async function clear() {
    if (!confirm("Clear all saved pins?")) return;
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
      (media === "all" || (media === "video") === p.video),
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
          <ol className="list" style={{ paddingLeft: 0, listStyle: "none" }}>
            {shown.slice(0, 300).map((p, i) => (
              <li key={p.id} style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "10px 0", borderTop: "1px solid var(--line)" }}>
                <b style={{ minWidth: 24 }}>{i + 1}</b>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {p.image && <img className="thumb big" src={p.image} alt="" loading="lazy" referrerPolicy="no-referrer" />}
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div>
                    <b>{fmt(p.saves)}</b> saves · <b>{fmt(p.likes)}</b> likes
                    {p.comments ? ` · ${fmt(p.comments)} comments` : ""}
                    {p.video ? " · video" : ""}
                  </div>
                  <div style={{ overflowWrap: "anywhere" }}>{p.title || p.text.slice(0, 160)}</div>
                  <div className="muted" style={{ fontSize: 13 }}>
                    {[p.author, age(p.postedAt), p.group, `“${p.query}”`].filter(Boolean).join(" · ")}
                  </div>
                  <div style={{ fontSize: 13 }}>
                    {p.url && <a href={p.url} target="_blank" rel="noreferrer">Open pin</a>}
                    {p.link && (
                      <>
                        {" · "}
                        <a href={p.link} target="_blank" rel="noreferrer">Source site</a>
                      </>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ol>
          {shown.length > 300 && <p className="muted">Showing the top 300. Use the filters to see the rest.</p>}
        </div>
      )}
    </>
  );
}
