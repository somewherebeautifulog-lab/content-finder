"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { post } from "@/lib/client";
import { SOURCE_LABELS, type SourceKey } from "@/lib/types";

type Run = { key: string; source: SourceKey; platform: string; query: string; expected: number; usd: number; on: boolean };

/** Shows every search (topic) before it runs; the user ticks which ones to run. */
export default function SearchPlan({ pageId, disabled }: { pageId: string; disabled?: boolean }) {
  const router = useRouter();
  const [runs, setRuns] = useState<Run[] | null>(null);
  const [target, setTarget] = useState(150);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    post<{ runs: Run[]; target: number }>("/api/run", { pageId, action: "preview" }).then((j) => {
      setRuns(j.runs ?? []);
      setTarget(j.target ?? 150);
    });
  }, [pageId]);

  if (!runs) return <div className="card muted">Loading searches…</div>;
  if (!runs.length) return <div className="card muted">No searches yet: add competitors or keywords above.</div>;

  const on = runs.filter((r) => r.on);
  const posts = on.reduce((s, r) => s + r.expected, 0);
  const usd = on.reduce((s, r) => s + r.usd, 0);
  const groups = [...new Set(runs.map((r) => r.source))];
  const toggle = (key: string) => setRuns(runs.map((r) => (r.key === key ? { ...r, on: !r.on } : r)));

  async function start() {
    setBusy(true);
    setMsg("Starting searches…");
    const j = await post("/api/run", { pageId, action: "search", keys: on.map((r) => r.key) });
    setMsg(j.message ?? j.error ?? "");
    setBusy(false);
    router.refresh();
  }

  return (
    <div className="card">
      <h3 className="title">Searches to run</h3>
      <p className="muted" style={{ marginTop: 0 }}>
        Picked for a small batch of about {target} posts (change it in Settings). Tick or untick topics, then start. Nothing is
        written yet: you review the posts first.
      </p>
      {groups.map((g) => (
        <div key={g}>
          <div className="label">{SOURCE_LABELS[g] ?? g}</div>
          {runs
            .filter((r) => r.source === g)
            .map((r) => (
              <label key={r.key} className="check">
                <input type="checkbox" checked={r.on} onChange={() => toggle(r.key)} />
                <span style={{ flex: 1 }}>
                  {r.query.replace(/^https?:\/\/(www\.)?facebook\.com\//i, "")}
                  {g === "similar" && <span className="muted"> · {r.platform}</span>}
                </span>
                <span className="muted">~{r.expected}</span>
              </label>
            ))}
        </div>
      ))}
      <div className="btns">
        <button className="primary" disabled={busy || disabled || !on.length} onClick={start}>
          Search {on.length} topics · ~{posts} posts · ~${usd.toFixed(2)}
        </button>
      </div>
      {msg && <p className="muted">{msg}</p>}
    </div>
  );
}
