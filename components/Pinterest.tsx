"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { post } from "@/lib/client";
import type { PinterestState } from "@/lib/pinterest";

const fmt = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${Math.round(n / 1e3)}k` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : `${Math.round(n)}`);
const age = (iso?: string) => {
  if (!iso || isNaN(Date.parse(iso))) return "";
  const d = (Date.now() - Date.parse(iso)) / 864e5;
  return d < 1 ? "today" : d < 60 ? `${Math.round(d)}d ago` : d < 730 ? `${Math.round(d / 30)}mo ago` : `${Math.round(d / 365)}y ago`;
};

const MINS = [
  { k: 1000, label: "1k+" },
  { k: 100, label: "100+" },
  { k: 0, label: "All" },
] as const;

/** Pinterest pins for your keywords, ranked by saves + likes. */
export default function Pinterest({ pageId, data }: { pageId: string; data: PinterestState }) {
  const router = useRouter();
  const [queries, setQueries] = useState(data.queries.join("\n"));
  const [msg, setMsg] = useState(data.message ?? "");
  const [busy, setBusy] = useState(false);
  const [min, setMin] = useState(100);
  const [kw, setKw] = useState("all");
  const [media, setMedia] = useState<"all" | "video" | "photo">("all");

  const n = queries.split(/[\n,]+/).filter((q) => q.trim()).length;

  async function act(action: string, extra: object = {}) {
    setBusy(true);
    setMsg(action === "pinSearch" ? "Searching Pinterest… (about 10-30 seconds)" : "");
    const j = await post("/api/run", { pageId, action, ...extra });
    setMsg(j.message ?? j.error ?? "");
    setBusy(false);
    router.refresh();
  }

  const kws = useMemo(() => [...new Set(data.items.map((p) => p.query))], [data.items]);
  const shown = data.items.filter(
    (p) => p.score >= min && (kw === "all" || p.query === kw) && (media === "all" || (media === "video") === p.video),
  );

  return (
    <>
      <div className="card">
        <h3 className="title">Search Pinterest</h3>
        <p className="muted" style={{ marginTop: 0 }}>
          One keyword per line. Pins are ranked by <b>saves + likes</b>. About $0.0035 per keyword (50 pins each).
        </p>
        <textarea rows={6} value={queries} onChange={(e) => setQueries(e.target.value)} style={{ width: "100%" }} />
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
          <button
            className="primary"
            disabled={busy || !n}
            onClick={() => act("pinSearch", { queries })}
          >
            {busy ? "Searching…" : `Search ${n} keyword${n === 1 ? "" : "s"} (~$${(n * 0.0035).toFixed(3)})`}
          </button>
          {data.items.length > 0 && (
            <button disabled={busy} onClick={() => confirm("Clear all saved pins?") && act("pinClear")}>
              Clear results
            </button>
          )}
        </div>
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
            {shown.map((p, i) => (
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
                    {[p.author, age(p.postedAt), `“${p.query}”`].filter(Boolean).join(" · ")}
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
        </div>
      )}
    </>
  );
}
