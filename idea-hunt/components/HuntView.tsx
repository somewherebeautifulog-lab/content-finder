"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Hunt, Problem, StepName } from "@/lib/types";

const STEP_LABEL: Record<StepName, string> = {
  reddit: "Search Reddit (last 12 months)",
  comments: "Read the comments",
  apps: "Bad reviews of the top apps",
  analyze: "Claude finds the problems",
};
const ORDER: StepName[] = ["reddit", "comments", "apps", "analyze"];

async function api(body: object) {
  const res = await fetch("/api/hunt", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return (await res.json().catch(() => ({ error: `${res.status} ${res.statusText}` }))) as { error?: string; state?: string; note?: string };
}

function brief(h: Hunt, p: Problem): string {
  return [
    `Build a ${p.idea.type} called "${p.idea.name}".`,
    ``,
    `Problem: ${p.title}`,
    `Who has it: ${p.who}`,
    p.description,
    ``,
    `What people say (real quotes):`,
    ...p.quotes.map((q) => `- "${q.text}"`),
    ``,
    p.existingApps.length ? `Apps they tried: ${p.existingApps.join(", ")}. Why they fail: ${p.whyTheyFail}` : `Why current options fail: ${p.whyTheyFail}`,
    ``,
    `Build this ONE feature first (v1): ${p.idea.v1}`,
    `Pitch: ${p.idea.pitch}`,
    `Pricing idea: ${p.idea.pricing}`,
    `Use these words in the store listing / landing page: ${p.listingWords.join(" · ")}`,
    ``,
    `(Found by Idea Hunt, topic "${h.topic}": ${p.people} different people describe this.)`,
  ].join("\n");
}

export default function HuntView({ hunt }: { hunt: Hunt }) {
  const router = useRouter();
  const [running, setRunning] = useState<StepName | null>(null);
  const [msg, setMsg] = useState("");
  const [tab, setTab] = useState<"ideas" | "reddit" | "apps">("ideas");
  const [copied, setCopied] = useState(-1);
  const started = useRef(false);

  const pending = ORDER.filter((s) => hunt.steps[s] === "todo" || hunt.steps[s] === "running");

  async function runPending() {
    for (const s of ORDER) {
      if (hunt.steps[s] !== "todo" && hunt.steps[s] !== "running") continue;
      setRunning(s);
      setMsg(`${hunt.mode === "humor" && s === "analyze" ? "Claude finds the running jokes" : STEP_LABEL[s]}… ${s === "analyze" ? "(1–3 minutes)" : "(about 30 seconds)"} Keep this page open.`);
      const j = await api({ action: "step", id: hunt.id, step: s });
      if (j.error) {
        setMsg(`Error: ${j.error}`);
        break;
      }
      router.refresh();
    }
    setRunning(null);
    setMsg("");
    router.refresh();
  }

  useEffect(() => {
    if (!started.current && pending.length) {
      started.current = true;
      void runPending();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function rerun(step: StepName) {
    await api({ action: "rerun", id: hunt.id, step });
    hunt.steps[step] = "todo";
    started.current = true;
    await runPending();
  }

  async function toggleSave(i: number, saved: boolean) {
    await api({ action: "save", id: hunt.id, index: i, saved });
    router.refresh();
  }

  async function remove() {
    if (!confirm(`Delete the hunt “${hunt.topic}”?`)) return;
    await api({ action: "delete", id: hunt.id });
    router.push("/");
    router.refresh();
  }

  const hot = hunt.problems.filter((p) => p.people >= 3).length;
  const humor = hunt.mode === "humor";
  const jokes = hunt.jokes ?? [];
  const label = (s: StepName) => (humor && s === "analyze" ? "Claude finds the running jokes" : STEP_LABEL[s]);

  return (
    <>
      <div className="card">
        <div className="steps">
          {ORDER.map((s) => (
            <div key={s} className="step">
              <span>
                {hunt.steps[s] === "done" ? "✅" : hunt.steps[s] === "error" ? "⚠️" : hunt.steps[s] === "skip" ? "➖" : running === s ? "⏳" : "○"} {label(s)}
                {hunt.stepNotes[s] && <span className="muted"> · {hunt.stepNotes[s]}</span>}
              </span>
              {!running && (hunt.steps[s] === "error" || (s === "analyze" && hunt.steps[s] !== "todo")) && (
                <button className="small" onClick={() => rerun(s)}>
                  {s === "analyze" && hunt.steps[s] === "done" ? "Analyze again" : s === "analyze" && hunt.steps[s] === "skip" ? "Analyze with Claude" : "Retry"}
                </button>
              )}
            </div>
          ))}
        </div>
        {msg && <p className="muted" style={{ marginBottom: 0 }}>{msg}</p>}
        <p className="muted" style={{ marginBottom: 0 }}>Cost so far: ${hunt.costUsd.toFixed(3)}</p>
        {!running && (hunt.posts.length > 0 || hunt.apps.length > 0) && (
          <>
            <div className="label">Send to Claude in chat</div>
            <div className="btns" style={{ marginTop: 6 }}>
              <a className="btn primary" href={`/hunt/${hunt.id}/print`} target="_blank" rel="noreferrer">
                Download PDF
              </a>
              <a className="btn" href={`/api/export/${hunt.id}`}>
                Download text file
              </a>
            </div>
          </>
        )}
      </div>

      <div className="sub">
        <button className={`chip ${tab === "ideas" ? "on" : ""}`} onClick={() => setTab("ideas")}>
          {humor ? `Jokes & shirt lines (${jokes.length})` : `Ideas (${hunt.problems.length})`}
        </button>
        <button className={`chip ${tab === "reddit" ? "on" : ""}`} onClick={() => setTab("reddit")}>
          Reddit ({hunt.posts.length})
        </button>
        {!humor && (
          <button className={`chip ${tab === "apps" ? "on" : ""}`} onClick={() => setTab("apps")}>
            Apps ({hunt.apps.length})
          </button>
        )}
      </div>

      {tab === "ideas" && humor && (
        <>
          {hunt.summary && (
            <div className="card">
              <div className="label" style={{ marginTop: 0 }}>What they joke about</div>
              <p style={{ margin: "4px 0 0" }}>{hunt.summary}</p>
            </div>
          )}
          {!jokes.length && <p className="muted">{pending.length ? "Jokes appear here when the hunt finishes." : "No jokes yet."}</p>}
          {jokes.map((j, i) => (
            <div key={i} className={`card prob ${j.people >= 3 ? "hot" : ""}`}>
              <div className="row between" style={{ alignItems: "flex-start" }}>
                <h3 className="title">{j.theme}</h3>
                <button className="small" style={{ background: "none", fontSize: 20, padding: 0 }} title="Save" onClick={() => toggleSave(i, !j.saved)}>
                  {j.saved ? "⭐" : "☆"}
                </button>
              </div>
              <div>
                <span className={`pill ${j.people >= 3 ? "green" : "gray"}`}>
                  {j.people} {j.people === 1 ? "person" : "people"}
                </span>
                <span className="pill">{j.upvotes.toLocaleString("en-US")} upvotes</span>
                <span className="pill">Shirt score {j.score}/10</span>
              </div>
              <p style={{ margin: "8px 0 4px" }}>{j.why}</p>
              <div className="label">T-shirt / quote lines</div>
              {j.lines.map((l, k) => (
                <div key={k} style={{ fontSize: 17, fontWeight: 600, margin: "4px 0" }}>
                  “{l}”
                </div>
              ))}
              <div className="btns" style={{ marginTop: 6 }}>
                <button
                  className="small"
                  onClick={() => {
                    navigator.clipboard.writeText(j.lines.join("\n"));
                    setCopied(i);
                    setTimeout(() => setCopied(-1), 1500);
                  }}
                >
                  {copied === i ? "Copied ✓" : "Copy lines"}
                </button>
              </div>
              <div className="label">What people said on Reddit</div>
              {j.quotes.map((q, k) => (
                <div key={k} className="quote">
                  “{q.text}”{" "}
                  {q.source && (
                    <a href={q.source.url} target="_blank" rel="noreferrer">
                      {q.source.kind === "comment" ? "comment" : "post"} ↗
                    </a>
                  )}
                </div>
              ))}
              <details>
                <summary>All {j.refs.length} sources</summary>
                {j.refs.map((r) => (
                  <div key={r.ref} className="muted">
                    <a href={r.url} target="_blank" rel="noreferrer">{r.label}</a> · {r.author}
                  </div>
                ))}
              </details>
            </div>
          ))}
        </>
      )}

      {tab === "ideas" && !humor && (
        <>
          {hunt.summary && (
            <div className="card">
              <div className="label" style={{ marginTop: 0 }}>Summary</div>
              <p style={{ margin: "4px 0 0" }}>{hunt.summary}</p>
              <p className="muted" style={{ marginBottom: 0 }}>
                {hot} of {hunt.problems.length} problems are described by 3 or more different people.
              </p>
            </div>
          )}
          {!hunt.problems.length && <p className="muted">{pending.length ? "Ideas appear here when the hunt finishes." : "No ideas yet."}</p>}
          {hunt.problems.map((p, i) => (
            <div key={i} className={`card prob ${p.people >= 3 ? "hot" : ""}`}>
              <div className="row between" style={{ alignItems: "flex-start" }}>
                <h3 className="title">{p.title}</h3>
                <button className="small" style={{ background: "none", fontSize: 20, padding: 0 }} title="Save idea" onClick={() => toggleSave(i, !p.saved)}>
                  {p.saved ? "⭐" : "☆"}
                </button>
              </div>
              <div>
                <span className={`pill ${p.people >= 3 ? "green" : "gray"}`}>
                  {p.people} {p.people === 1 ? "person" : "people"}
                  {p.people >= 3 ? " ✓" : ""}
                </span>
                <span className="pill">Score {p.score}/10</span>
                <span className="pill gray">{p.idea.type}</span>
              </div>
              <p style={{ margin: "8px 0 4px" }}>{p.description}</p>
              <div className="muted">Who: {p.who}</div>
              {p.quotes.map((q, j) => (
                <div key={j} className="quote">
                  “{q.text}”{" "}
                  {q.source && (
                    <a href={q.source.url} target="_blank" rel="noreferrer">
                      {q.source.kind === "review" ? q.source.label : q.source.kind === "comment" ? "comment" : "post"} ↗
                    </a>
                  )}
                </div>
              ))}
              <div className="label">Idea: {p.idea.name}</div>
              <div style={{ fontSize: 15 }}>{p.idea.pitch}</div>
              <div style={{ fontSize: 15, marginTop: 4 }}>
                <b>Build first:</b> {p.idea.v1}
              </div>
              <div className="muted" style={{ marginTop: 4 }}>💰 {p.idea.pricing}</div>
              {(p.existingApps.length > 0 || p.whyTheyFail) && (
                <div className="muted" style={{ marginTop: 4 }}>
                  {p.existingApps.length > 0 && <>Tried: {p.existingApps.join(", ")}. </>}
                  {p.whyTheyFail}
                </div>
              )}
              <div className="muted" style={{ marginTop: 4 }}>Their words: {p.listingWords.map((w) => `“${w}”`).join(" · ")}</div>
              <div className="muted" style={{ marginTop: 4 }}>{p.scoreReason}</div>
              <details>
                <summary>All {p.refs.length} sources</summary>
                {p.refs.map((r) => (
                  <div key={r.ref} style={{ fontSize: 13, margin: "4px 0" }}>
                    <a href={r.url} target="_blank" rel="noreferrer">
                      {r.label}
                    </a>{" "}
                    <span className="muted">{r.author}</span>
                  </div>
                ))}
              </details>
              <div className="btns">
                <button
                  onClick={async () => {
                    await navigator.clipboard.writeText(brief(hunt, p));
                    setCopied(i);
                    setTimeout(() => setCopied(-1), 2000);
                  }}
                >
                  {copied === i ? "Copied ✓" : "Copy brief for Claude Code"}
                </button>
              </div>
            </div>
          ))}
        </>
      )}

      {tab === "reddit" && (
        <div className="card">
          <p className="muted" style={{ marginTop: 0 }}>Ranked by problem words × upvotes and comments. Posts from the last 12 months only.</p>
          {hunt.posts.map((p) => (
            <div key={p.id} className="post">
              <a href={p.url} target="_blank" rel="noreferrer">
                <b>{p.title}</b>
              </a>
              <div className="muted">
                r/{p.subreddit} · {p.score} upvotes · {p.comments} comments · {p.createdAt.slice(0, 10)}
              </div>
              {p.body && (
                <details>
                  <summary>Read post{p.topComments?.length ? ` and ${p.topComments.length} comments` : ""}</summary>
                  <div className="body">{p.body}</div>
                  {p.topComments?.map((c) => (
                    <div key={c.id} className="cm">
                      <span className="muted">
                        u/{c.author} · {c.score} upvotes
                      </span>
                      {"\n"}
                      {c.body}
                    </div>
                  ))}
                </details>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === "apps" &&
        hunt.apps.map((a) => (
          <div key={`${a.store}-${a.id}`} className="card">
            <div className="row" style={{ gap: 10 }}>
              {a.icon ? <img className="icon" src={a.icon} alt="" /> : <div className="icon" />}
              <div>
                <a href={a.url} target="_blank" rel="noreferrer">
                  <b>{a.name}</b>
                </a>
                <div className="muted">
                  {a.store === "apple" ? "App Store" : "Google Play"} · {a.rating}★ · {a.ratingCount ? `${a.ratingCount.toLocaleString()} ratings` : `${a.downloads ?? "?"} downloads`} · {a.developer}
                </div>
              </div>
            </div>
            <details>
              <summary>{a.reviews.length} bad reviews</summary>
              {a.reviews.map((v) => (
                <div key={v.id} className="cm">
                  <span className="muted">
                    {"★".repeat(v.rating)} · {v.date.includes("T") ? v.date.slice(0, 10) : v.date}
                  </span>
                  {"\n"}
                  {v.title ? `${v.title}: ` : ""}
                  {v.text}
                </div>
              ))}
            </details>
          </div>
        ))}

      <div className="btns" style={{ marginTop: 24 }}>
        <button className="skip" onClick={remove} disabled={!!running}>
          Delete this hunt
        </button>
      </div>
    </>
  );
}
