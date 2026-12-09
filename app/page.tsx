import Link from "next/link";
import { connection } from "next/server";
import ActionButton from "@/components/ActionButton";
import Competitors from "@/components/Competitors";
import IdeaCard from "@/components/IdeaCard";
import JobBar from "@/components/JobBar";
import PageLink from "@/components/PageLink";
import Review from "@/components/Review";
import SearchPlan from "@/components/SearchPlan";
import { getCandidates, getConfig, getIdeas, getSpend, getState, getViral } from "@/lib/store";
import { walletBalance } from "@/lib/monid";
import type { GroupStat } from "@/lib/types";

const VIEWS = ["analysis", "viral", "topics", "found", "ideas", "used", "skipped"] as const;
type View = (typeof VIEWS)[number];

function Groups({ title, rows }: { title: string; rows: GroupStat[] }) {
  if (!rows.length) return null;
  return (
    <div className="card">
      <h3 className="title">{title}</h3>
      <table>
        <thead>
          <tr>
            <th></th>
            <th>Posts</th>
            <th>Avg shares</th>
            <th>vs page</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((g) => (
            <tr key={g.name}>
              <td>
                {g.name} {g.viral > 0 && <span className="badge">{g.viral} viral</span>}
              </td>
              <td>{g.posts}</td>
              <td>{g.avgShares}</td>
              <td className={`lift ${g.lift >= 1.2 ? "up" : g.lift <= 0.8 ? "down" : ""}`}>{g.lift}×</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function Home({ searchParams }: { searchParams: Promise<{ page?: string; view?: string }> }) {
  await connection();
  const sp = await searchParams;
  const cfg = await getConfig();
  const page = cfg.pages.find((p) => p.id === sp.page) ?? cfg.pages[0];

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

  const [ideas, state, candidates, viral] = await Promise.all([getIdeas(page.id), getState(page.id), getCandidates(page.id), getViral(page.id)]);
  const a = state.analysis;
  const running = !!state.job && (state.job.status === "collecting" || state.job.status === "writing");
  const review = !!state.reviewReadyAt && candidates.length > 0;
  const fallback: View = !a ? (viral.length ? "viral" : "analysis") : review ? "found" : ideas.some((i) => i.status === "new") ? "ideas" : "topics";
  const view: View = VIEWS.includes(sp.view as View) ? (sp.view as View) : fallback;

  const newIdeas = ideas.filter((i) => i.status === "new");
  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);
  const usedToday = ideas.filter((i) => i.status === "used" && i.decidedAt && Date.parse(i.decidedAt) >= +todayStart).length;
  const href = (v: View) => `/?page=${page.id}&view=${v}`;
  const jobLabel =
    state.job?.kind === "own"
      ? `Reading your page: ${state.ownPosts.length && state.ownFetchedAt && Date.parse(state.ownFetchedAt) >= Date.parse(state.job.startedAt) ? state.ownPosts.length : 0} posts so far (Monid is slow today: up to a few minutes per post)`
      : state.job?.kind === "viral"
      ? `Searching Facebook (last 7 days): ${state.job.runs.filter((r) => r.done).length} of ${state.job.runs.length} searches done. Each takes 1-5 minutes.`
      : state.job?.kind === "analyze"
      ? state.job.status === "writing"
        ? "Analyzing your posts with AI (1-3 min)…"
        : "Fetching your latest 50 posts…"
      : `Searching: ${state.job?.runs.filter((r) => r.done).length ?? 0} of ${state.job?.runs.length ?? 0} searches done`;

  const steps: { v: View; n: number; name: string; done: boolean }[] = [
    { v: "analysis", n: 1, name: "My page", done: !!a },
    { v: "viral", n: 0, name: `Viral this week${viral.length ? ` (${viral.length})` : ""}`, done: false },
    { v: "topics", n: 2, name: "Topics", done: review || newIdeas.length > 0 },
    { v: "found", n: 3, name: `Found${review ? ` (${candidates.length})` : ""}`, done: false },
    { v: "ideas", n: 4, name: `Ideas (${newIdeas.length})`, done: false },
  ];

  return (
    <>
      {header}
      <main className="wrap">
        <div className="stats">
          <div className="stat">
            <span className="muted">Used today</span>
            <b>{usedToday} / {page.postsPerDay}</b>
          </div>
          <div className="stat">
            <span className="muted">New ideas</span>
            <b>{newIdeas.length}</b>
          </div>
          <div className="stat">
            <span className="muted">Spent this month</span>
            <b>${spend.totalUsd.toFixed(2)} / ${cfg.monthlyCapUsd}</b>
            <div className={`bar ${pct > 85 ? "warn" : ""}`}>
              <i style={{ width: `${pct}%` }} />
            </div>
          </div>
        </div>

        <nav className="steps">
          {steps.map((s) => (
            <Link key={s.v} href={href(s.v)} className={`step ${view === s.v ? "on" : ""} ${s.done ? "done" : ""}`}>
              <b>{s.done ? "✓" : s.n ? `Step ${s.n}` : "Simple"}</b>
              {s.name}
            </Link>
          ))}
        </nav>

        <JobBar pageId={page.id} running={running} label={jobLabel} />
        {!running && state.lastJob && (
          <p className={`muted ${state.lastJob.status === "failed" ? "err" : ""}`}>
            Last step ({state.lastJob.kind}) {new Date(state.lastJob.finishedAt).toLocaleString()}: {state.lastJob.message ?? state.lastJob.status}
            {state.lastJob.costUsd ? ` · $${state.lastJob.costUsd.toFixed(3)}` : ""}
            {balance !== null && ` · Monid wallet $${balance.toFixed(2)}`}
          </p>
        )}

        {view === "analysis" && (
          <>
            <div className="card">
              <PageLink pageId={page.id} url={page.url} />
              <ActionButton
                pageId={page.id}
                action="fetchOwn"
                disabled={running || !page.url}
                label={state.ownPosts.length ? "Fetch my posts again (no AI)" : "Fetch my posts (no AI)"}
                confirm="Fetch your latest 50 posts? No AI, about $0.06."
                busyText="Starting…"
                className={state.ownPosts.length ? "" : "primary"}
              />
              <ActionButton
                pageId={page.id}
                action="analyze"
                disabled={running || !page.url}
                label={a ? "Analyze again" : "Analyze my page"}
                confirm="Fetch your latest 50 posts and analyze them with AI? (about $0.50)"
                busyText="Fetching your latest 50 posts… this takes 1-3 minutes, keep this page open."
                className=""
              />
              <p className="muted" style={{ marginBottom: 0 }}>
                Reads your latest 50 public posts, finds the viral ones by share ratio and explains what type of content works.
                {a && ` Last analyzed ${new Date(a.at).toLocaleDateString()}. It re-runs by itself every 7 days.`}
              </p>
            </div>

            {a && (
              <>
                <div className="stats">
                  <div className="stat"><span className="muted">Posts analyzed</span><b>{a.postsAnalyzed}</b></div>
                  <div className="stat"><span className="muted">Viral posts</span><b>{state.ownPosts.filter((p) => p.viral).length}</b></div>
                  <div className="stat"><span className="muted">Median shares</span><b>{a.medianShares}</b></div>
                </div>
                <div className="card">
                  <h3 className="title">Summary</h3>
                  <p style={{ marginTop: 0 }}>{a.summary}</p>
                  <div className="label">What goes viral</div>
                  <ul className="list">{a.whatGoesViral.map((x) => <li key={x}>{x}</li>)}</ul>
                  <div className="label">What works</div>
                  <ul className="list">{a.whatWorks.map((x) => <li key={x}>{x}</li>)}</ul>
                  <div className="label">What flops</div>
                  <ul className="list">{a.whatFlops.map((x) => <li key={x}>{x}</li>)}</ul>
                </div>
                <Groups title="By content type" rows={a.byType} />
                <Groups title="By topic" rows={a.byTopic} />
                <Groups title="By format" rows={a.byFormat} />
                <Groups title="By weekday" rows={a.byWeekday} />
                <Link className="btn primary" href={href("topics")}>Next: choose topics →</Link>
              </>
            )}
            {state.ownPosts.length > 0 && (
              <div className="card">
                <h3 className="title">Your posts, by share ratio ({state.ownPosts.length})</h3>
                <p className="muted" style={{ marginTop: 0 }}>
                  Share ratio = shares ÷ (likes + comments). <span className="badge">VIRAL</span> = at least 2× your median shares and a
                  top-quarter share ratio.
                  {state.ownFetchedAt && ` Fetched ${new Date(state.ownFetchedAt).toLocaleString()}.`}
                  {!a && " The AI analysis hasn't run yet (it needs the AI key)."}
                </p>
                <table>
                  <tbody>
                    {state.ownPosts.map((p) => (
                      <tr key={p.id}>
                        <td style={{ width: 60 }}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          {p.image && <img className="thumb" src={p.image} alt="" loading="lazy" referrerPolicy="no-referrer" />}
                        </td>
                        <td>
                          <a href={p.url} target="_blank" rel="noreferrer">{(p.text || "(image only)").slice(0, 90)}</a>{" "}
                          {p.viral && <span className="badge">VIRAL</span>}
                          <div className="muted">
                            {p.shares} shares · {p.likes} likes · {p.comments} comments · ratio {p.shareRatio}
                            {p.contentType && ` · ${p.contentType} · ${p.topic} · ${p.format}`}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {view === "viral" && (
          <>
            <div className="card">
              <h3 className="title">Viral on Facebook this week</h3>
              <p className="muted" style={{ marginTop: 0 }}>
                Searches Facebook for posts from the last 7 days and lists the most shared first. No AI and nothing to choose: the searches
                use the opening words of your viral posts, so it finds content like yours. About $0.11 a run.
              </p>
              <ActionButton
                pageId={page.id}
                action="viral"
                disabled={running}
                label={viral.length ? "Search again" : "Find viral posts"}
                busyText="Starting the searches…"
              />
              {state.viralAt && (
                <p className="muted" style={{ marginBottom: 0 }}>
                  Last search {new Date(state.viralAt).toLocaleString()}
                  {state.viralQueries?.length ? `: ${state.viralQueries.join(" · ")}` : ""}
                </p>
              )}
            </div>
            {viral.length > 0 && (
              <div className="card">
                <table>
                  <tbody>
                    {viral.map((p, n) => {
                      const ratio = Math.round((p.shares / Math.max(1, p.likes + p.comments)) * 100) / 100;
                      return (
                        <tr key={p.key}>
                          <td style={{ width: 60 }}>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            {p.image && <img className="thumb" src={p.image} alt="" loading="lazy" referrerPolicy="no-referrer" />}
                          </td>
                          <td>
                            <span className="muted">{n + 1}.</span>{" "}
                            <a href={p.url} target="_blank" rel="noreferrer">{(p.text || "(image only)").slice(0, 140)}</a>{" "}
                            {ratio >= 0.2 && p.shares >= 20 && <span className="badge">HIGH SHARES</span>}
                            <div className="muted">
                              <b>{p.shares} shares</b> · {p.likes} reactions · {p.comments} comments · ratio {ratio}
                              {p.author && ` · ${p.author}`}
                              {p.postedAt && ` · ${new Date(p.postedAt).toLocaleDateString()}`}
                              {p.query && ` · search “${p.query}”`}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {view === "topics" && (
          <>
            {!a && <div className="card err">Analyze your page first (step 1). The searches are built from what goes viral on your page.</div>}
            <Competitors pageId={page.id} competitors={page.competitors} keywords={page.keywords} suggested={a?.suggestedKeywords ?? []} />
            {a && (
              <>
                {state.learnedQueries.length > 0 && (
                  <p className="muted">“More like my viral posts” searches from the analysis: {state.learnedQueries.join(" · ")}</p>
                )}
                <SearchPlan
                  key={`${page.competitors.join()}|${page.keywords.join()}|${page.searchSize}`}
                  pageId={page.id}
                  disabled={running}
                />
                {review && <p className="muted">You already have found posts waiting: <Link href={href("found")}>review them</Link>.</p>}
              </>
            )}
          </>
        )}

        {view === "found" &&
          (review ? (
            <Review key={state.reviewReadyAt} pageId={page.id} candidates={candidates} ideasPerDay={page.ideasPerDay} />
          ) : (
            <div className="card muted">
              No found posts waiting. Run a search in <Link href={href("topics")}>Topics</Link>.
            </div>
          ))}

        {(view === "ideas" || view === "used" || view === "skipped") && (
          <>
            <nav className="sub">
              {(["ideas", "used", "skipped"] as View[]).map((v) => (
                <Link key={v} href={href(v)} className={`chip ${view === v ? "on" : ""}`}>
                  {v === "ideas" ? "New" : v[0].toUpperCase() + v.slice(1)} ({ideas.filter((i) => i.status === (v === "ideas" ? "new" : v)).length})
                </Link>
              ))}
            </nav>
            {(() => {
              const list =
                view === "ideas"
                  ? newIdeas.sort((x, y) => y.createdAt.localeCompare(x.createdAt) || y.score - x.score)
                  : ideas.filter((i) => i.status === view).sort((x, y) => (y.decidedAt ?? "").localeCompare(x.decidedAt ?? "")).slice(0, 100);
              return list.length ? (
                list.map((idea) => <IdeaCard key={idea.id} idea={idea} pageId={page.id} />)
              ) : (
                <div className="card muted">Nothing here yet.</div>
              );
            })()}
          </>
        )}
      </main>
    </>
  );
}
