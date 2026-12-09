import Link from "next/link";
import { connection } from "next/server";
import IdeaCard from "@/components/IdeaCard";
import RunButton from "@/components/RunButton";
import { getConfig, getIdeas, getSpend, getState } from "@/lib/store";
import { walletBalance } from "@/lib/monid";

type View = "new" | "used" | "skipped" | "viral";

export default async function Home({ searchParams }: { searchParams: Promise<{ page?: string; view?: string }> }) {
  await connection();
  const sp = await searchParams;
  const cfg = await getConfig();
  const page = cfg.pages.find((p) => p.id === sp.page) ?? cfg.pages[0];
  const view = (["new", "used", "skipped", "viral"].includes(sp.view ?? "") ? sp.view : "new") as View;

  const [spend, balance] = await Promise.all([getSpend(), walletBalance()]);
  const pct = cfg.monthlyCapUsd ? Math.min(100, (spend.totalUsd / cfg.monthlyCapUsd) * 100) : 100;

  const header = (
    <header className="top">
      <div className="wrap">
        <div className="row between">
          <span className="brand">Content Finder</span>
          <Link href="/settings">Settings</Link>
        </div>
        <nav className="tabs">
          {cfg.pages.map((p) => (
            <Link key={p.id} href={`/?page=${p.id}`} className={`tab ${p.id === page?.id ? "on" : ""}`}>
              {p.name}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );

  if (!page) {
    return (
      <>
        {header}
        <main className="wrap">
          <div className="card">
            <p>No pages yet.</p>
            <Link className="btn primary" href="/settings">Add your first page</Link>
          </div>
        </main>
      </>
    );
  }

  const [ideas, state] = await Promise.all([getIdeas(page.id), getState(page.id)]);
  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);
  const counts = {
    new: ideas.filter((i) => i.status === "new").length,
    used: ideas.filter((i) => i.status === "used").length,
    skipped: ideas.filter((i) => i.status === "skipped").length,
    viral: state.ownPosts.filter((p) => p.viral).length,
  };
  const usedToday = ideas.filter((i) => i.status === "used" && i.decidedAt && Date.parse(i.decidedAt) >= +todayStart).length;
  const list =
    view === "new"
      ? ideas.filter((i) => i.status === "new").sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.score - a.score)
      : ideas.filter((i) => i.status === view).sort((a, b) => (b.decidedAt ?? "").localeCompare(a.decidedAt ?? "")).slice(0, 100);
  const collecting = !!state.job && (state.job.status === "collecting" || state.job.status === "writing");

  return (
    <>
      {header}
      <main className="wrap">
        <div className="stats">
          <div className="stat">
            <span className="muted">Used today</span>
            <b>
              {usedToday} / {page.postsPerDay}
            </b>
          </div>
          <div className="stat">
            <span className="muted">New ideas</span>
            <b>{counts.new}</b>
          </div>
          <div className="stat">
            <span className="muted">Spent this month</span>
            <b>
              ${spend.totalUsd.toFixed(2)} / ${cfg.monthlyCapUsd}
            </b>
            <div className={`bar ${pct > 85 ? "warn" : ""}`}>
              <i style={{ width: `${pct}%` }} />
            </div>
          </div>
        </div>

        <div className="card">
          <RunButton pageId={page.id} collecting={collecting} />
          <p className="muted" style={{ marginBottom: 0 }}>
            {collecting
              ? `Search in progress since ${new Date(state.job!.startedAt).toLocaleString()} (${state.job!.runs.filter((r) => r.done).length}/${state.job!.runs.length} done). It finishes on its own; tap "Check progress" to speed it up.`
              : state.lastJob
                ? `Last run ${new Date(state.lastJob.finishedAt).toLocaleString()}: ${state.lastJob.message ?? state.lastJob.status}${state.lastJob.costUsd ? ` · $${state.lastJob.costUsd.toFixed(3)}` : ""}`
                : "Runs automatically every morning."}
            {balance !== null && ` · Monid wallet $${balance.toFixed(2)}`}
          </p>
        </div>

        <nav className="sub">
          {(["new", "used", "skipped", "viral"] as View[]).map((v) => (
            <Link key={v} href={`/?page=${page.id}&view=${v}`} className={`chip ${view === v ? "on" : ""}`}>
              {v === "viral" ? "My posts" : v[0].toUpperCase() + v.slice(1)} ({counts[v]})
            </Link>
          ))}
        </nav>

        {view === "viral" ? (
          <div className="card">
            <p className="muted" style={{ marginTop: 0 }}>
              Your latest public posts, sorted by share ratio (shares ÷ (likes + comments)). <span className="badge">VIRAL</span> = at
              least 2× your median shares and a top-quarter share ratio.
              {state.ownAnalyzedAt && ` Updated ${new Date(state.ownAnalyzedAt).toLocaleDateString()}.`}
            </p>
            {state.ownPosts.length === 0 && <p>No analysis yet. Add the page URL in Settings and run a search.</p>}
            <table>
              <tbody>
                {state.ownPosts.map((p) => (
                  <tr key={p.id}>
                    <td style={{ width: 60 }}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {p.image && <img className="thumb" src={p.image} alt="" referrerPolicy="no-referrer" />}
                    </td>
                    <td>
                      <a href={p.url} target="_blank" rel="noreferrer">
                        {(p.text || "(image only)").slice(0, 90)}
                      </a>{" "}
                      {p.viral && <span className="badge">VIRAL</span>}
                      <div className="muted">
                        {p.shares} shares · {p.likes} likes · {p.comments} comments · ratio {p.shareRatio}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {state.learnedQueries.length > 0 && (
              <p className="muted">“More like my viral posts” searches: {state.learnedQueries.join(" · ")}</p>
            )}
          </div>
        ) : list.length === 0 ? (
          <div className="card muted">Nothing here yet.</div>
        ) : (
          list.map((idea) => <IdeaCard key={idea.id} idea={idea} pageId={page.id} />)
        )}
      </main>
    </>
  );
}
