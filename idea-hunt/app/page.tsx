import Link from "next/link";
import NewHunt from "@/components/NewHunt";
import { capUsd, getSpend, listHunts } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [hunts, spend] = await Promise.all([listHunts(), getSpend()]);
  const cap = capUsd();
  return (
    <>
      <div className="top">
        <div className="wrap row between" style={{ paddingBottom: 12 }}>
          <span className="brand">💡 Idea Hunt</span>
          <span className="muted" style={{ color: "#cbd5e1" }}>
            ${spend.totalUsd.toFixed(2)} of ${cap} this month
          </span>
        </div>
      </div>
      <main className="wrap">
        <NewHunt />
        <div className="card">
          <h3 className="title">How it works</h3>
          <ol className="muted" style={{ paddingLeft: 18, margin: 0, fontSize: 14 }}>
            <li>Reads the top posts of the last 12 months in the subreddits you choose (or, without subreddits, searches Reddit for “is there an app…”, “I’d pay…”, “I wish…” about your topic), puts the posts that describe a problem first, and reads the comments.</li>
            <li>Finds the most used apps on the App Store and Google Play and reads their 1–3★ reviews.</li>
            <li>Press <b>Download PDF</b> and send it to Claude in chat: Claude groups it into problems and counts how many <b>different people</b> describe each one. 3+ people = worth building. (With an Anthropic key in Vercel, the app does this step by itself.)</li>
          </ol>
        </div>
        <h3 className="title" style={{ margin: "18px 0 8px" }}>Your hunts</h3>
        {!hunts.length && <p className="muted">No hunts yet. Start with a topic people already pay for: budgeting, meal planning, dog training, invoicing…</p>}
        {hunts.map((h) => (
          <Link key={h.id} href={`/hunt/${h.id}`} className="card" style={{ display: "block", color: "inherit" }}>
            <div className="row between">
              <b>{h.topic}</b>
              <span className="muted">{new Date(h.createdAt).toLocaleDateString()}</span>
            </div>
            <div className="muted">
              {h.done ? `${h.problems} ${h.humor ? "jokes" : "problems"} · ${h.posts} posts · ${h.apps} apps` : "Not finished: open to continue"} · ${h.costUsd.toFixed(3)}
            </div>
            {h.top && <div style={{ fontSize: 14, marginTop: 4 }}>Top: {h.top}</div>}
          </Link>
        ))}
      </main>
    </>
  );
}
