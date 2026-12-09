import { addSpend, getCandidates, getConfig, getIdeas, getSpend, getState, saveCandidates, saveIdeas, saveState, saveViral } from "./store";
import { getRun, isTerminal, runError, startRun } from "./monid";
import { fbRecentSearch, fbUrl, normalize, planSearch, type RunSpec } from "./sources";
import { analyzeOwn, rankItems } from "./score";
import { DupChecker } from "./dedupe";
import { writeIdeas } from "./ideas";
import { analyzePage } from "./analysis";
import { getRadar, startScan, stepRadar } from "./radar";
import type { Candidate, Idea, Item, Job, LastJob, PageConfig, PageState, RunRef } from "./types";

// Opus 5.5 with high reasoning: ~15 ideas per call keeps each call well under the 300 s function limit.
const AI_EST_PER_BATCH = 0.3;
const BATCH = 15;
const MAX_WAIT_MIN = 40;

async function pool<T, R>(xs: T[], n: number, fn: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(xs.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, xs.length) }, async () => {
      while (next < xs.length) {
        const i = next++;
        out[i] = await fn(xs[i], i);
      }
    }),
  );
  return out;
}

async function remainingBudget(): Promise<{ cap: number; spent: number; left: number }> {
  const [cfg, spend] = await Promise.all([getConfig(), getSpend()]);
  return { cap: cfg.monthlyCapUsd, spent: spend.totalUsd, left: cfg.monthlyCapUsd - spend.totalUsd };
}

const AI_EST_ANALYSIS = 0.5;
const REANALYZE_DAYS = 7;
const busy = (st: PageState) => !!st.job && (st.job.status === "collecting" || st.job.status === "writing");

async function loadPage(pageId: string) {
  const cfg = await getConfig();
  const page = cfg.pages.find((p) => p.id === pageId);
  return { cfg, page };
}

function finish(state: PageState, kind: LastJob["kind"], status: string, message: string, costUsd = 0, id = "x") {
  state.lastJob = { id, kind, finishedAt: new Date().toISOString(), status, message, costUsd };
}

/** Starts Monid runs for a list of searches. */
async function launch(pageId: string, kind: Job["kind"], specs: RunSpec[], state: PageState, pageName: string) {
  const jobId = `${pageId}-${kind}-${Date.now().toString(36)}`;
  const runs: RunRef[] = await pool(specs, 6, async (spec, i) => {
    const ref: RunRef = { source: spec.source, query: spec.query, platform: spec.platform, done: false, costUsd: 0, items: [] };
    try {
      const r = await startRun({
        provider: spec.provider,
        endpoint: spec.endpoint,
        input: spec.input,
        maxCost: Math.round(spec.maxCost * 1e6) / 1e6,
        tag: `content-finder-${pageId}`,
        idempotencyKey: `${jobId}-${i}`,
      });
      ref.runId = r.runId;
      if (isTerminal(r)) {
        ref.done = true;
        ref.costUsd = r.cost?.value ?? 0;
        ref.error = runError(r);
        if (!ref.error) ref.items = normalize(ref, r.output);
      }
    } catch (e) {
      ref.done = true;
      ref.error = e instanceof Error ? e.message : String(e);
    }
    return ref;
  });
  await addSpend(runs.filter((r) => r.done).map((r) => ({ kind: "monid" as const, usd: r.costUsd, note: `${pageName}: ${r.source} ${r.query}` })));
  state.job = { id: jobId, kind, startedAt: new Date().toISOString(), status: "collecting", runs };
  await saveState(pageId, state);
}

async function preflight(pageId: string, est: number) {
  const { cfg, page } = await loadPage(pageId);
  if (!page) return { error: "unknown page" } as const;
  if (!process.env.MONID_API_KEY) return { error: "MONID_API_KEY is missing: add it in Vercel → Project → Settings → Environment Variables" } as const;
  const state = await getState(pageId);
  if (busy(state) && Date.now() - Date.parse(state.job!.startedAt) < 120 * 6e4) return { error: "a run is already in progress" } as const;
  const budget = await remainingBudget();
  if (est > budget.left)
    return { error: `Monthly cap reached: $${budget.spent.toFixed(2)} of $${budget.cap} spent, this step needs ~$${est.toFixed(2)}. Raise the cap in Settings.` } as const;
  return { cfg, page, state } as const;
}

const OWN_TARGET = 50;
const OWN_CALL_USD = 0.00116;
// AnyAPI sources that can read country-limited pages and report shares, best first.
const OWN_ROUTES = ["anonymous-giraffe-5e3cbaa1", "anonymous-giraffe", "tiger"];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function runToEnd(r: Awaited<ReturnType<typeof startRun>>) {
  for (let i = 0; i < 30 && !isTerminal(r) && r.runId; i++) {
    await sleep(1500);
    r = await getRun(r.runId);
  }
  return r;
}

/**
 * Reads the page's latest posts page by page (1-2 posts per call). Uses AnyAPI because the
 * plain scraper sees nothing on pages with a country limit. Stays on the source that
 * answered first, since its cursor only works there.
 */
async function fetchOwnPosts(page: PageConfig, jobId: string): Promise<RunRef> {
  const ref: RunRef = { source: "own", query: page.url, platform: "facebook", done: true, costUsd: 0, items: [] };
  const seen = new Set<string>();
  let route: string | undefined;
  let cursor: string | undefined;
  let lastError = "";
  const t0 = Date.now();
  for (let call = 0; call < 60 && ref.items.length < OWN_TARGET && Date.now() - t0 < 200_000; call++) {
    const routes = route ? [route] : OWN_ROUTES;
    let got = false;
    for (const rt of routes) {
      try {
        const r = await runToEnd(
          await startRun({
            provider: "anyapi",
            endpoint: "/facebook.profile_posts",
            input: { body: { url: fbUrl(page.url), route: rt, ...(cursor ? { cursor } : {}) } },
            maxCost: 0.0025,
            tag: `content-finder-${page.id}`,
            idempotencyKey: `${jobId}-own-${call}-${rt}`,
          }),
        );
        ref.costUsd += r.cost?.value ?? 0;
        const err = runError(r);
        if (err) {
          lastError = err;
          continue;
        }
        route = rt;
        got = true;
        const fresh = normalize(ref, r.output).filter((i) => !seen.has(i.id));
        fresh.forEach((i) => seen.add(i.id));
        ref.items.push(...fresh);
        cursor = ((r.output as { data?: { nextCursor?: string } })?.data?.nextCursor) || undefined;
        if (!fresh.length) cursor = undefined; // pages can repeat: stop when nothing new comes back
        break;
      } catch (e) {
        lastError = e instanceof Error ? e.message : String(e);
      }
    }
    if (!got || !cursor) break;
  }
  if (!ref.items.length) ref.error = lastError || "no posts returned";
  ref.items = ref.items.slice(0, OWN_TARGET);
  return ref;
}

function keepOwn(state: PageState, items: Item[]) {
  const labels = new Map(state.ownPosts.map((p) => [p.id, p]));
  state.ownPosts = analyzeOwn(items).map((p) => {
    const old = labels.get(p.id);
    return old ? { ...p, contentType: old.contentType, topic: old.topic, format: old.format } : p;
  });
  state.ownFetchedAt = new Date().toISOString();
}

/**
 * Fetches the page's latest posts with no AI step, in the background: one Monid call at a
 * time (each returns 1-3 posts), saving the posts as they arrive so they show right away.
 * Each "collect" moves it on; it waits as long as Monid needs for each call.
 */
export async function fetchOwnOnly(pageId: string): Promise<string> {
  const { page: p0 } = await loadPage(pageId);
  if (p0 && !p0.url.trim()) return "Add your Facebook page link first";
  const pre = await preflight(pageId, OWN_TARGET * OWN_CALL_USD);
  if ("error" in pre) return pre.error!;
  const { page, state } = pre;
  state.job = { id: `${pageId}-own-${Date.now().toString(36)}`, kind: "own", startedAt: new Date().toISOString(), status: "collecting", runs: [], calls: 0 };
  await startOwnCall(page, state.job);
  await saveState(pageId, state);
  return await stepOwn(page, pageId, 40_000);
}

async function startOwnCall(page: PageConfig, job: Job) {
  const n = job.calls ?? 0;
  const tried = job.runs.filter((r) => r.error && !r.error.includes("rate")).length;
  const rt = job.route ?? OWN_ROUTES[Math.min(tried, OWN_ROUTES.length - 1)];
  const ref: RunRef = { source: "own", query: rt, platform: "facebook", done: false, costUsd: 0, items: [] };
  try {
    const r = await startRun({
      provider: "anyapi",
      endpoint: "/facebook.profile_posts",
      input: { body: { url: fbUrl(page.url), route: rt, ...(job.cursor ? { cursor: job.cursor } : {}) } },
      maxCost: 0.0025,
      tag: `content-finder-${page.id}`,
      idempotencyKey: `${job.id}-${n}`,
    });
    ref.runId = r.runId;
  } catch (e) {
    ref.done = true;
    ref.error = e instanceof Error ? e.message : String(e);
  }
  job.calls = n + 1;
  job.runs.push(ref);
}

/** Moves an "own" job on for up to `budgetMs`: reads finished calls, saves posts, starts the next call. */
async function stepOwn(page: PageConfig, pageId: string, budgetMs: number): Promise<string> {
  const t0 = Date.now();
  const state = await getState(pageId);
  const job = state.job;
  if (!job || job.kind !== "own" || job.status !== "collecting") return "nothing to collect";
  if (job.busyUntil && job.busyUntil > Date.now()) return "Still reading your page…";
  job.busyUntil = Date.now() + budgetMs + 20_000;
  await saveState(pageId, state);
  let note = "";
  while (Date.now() - t0 < budgetMs) {
    const cur = job.runs[job.runs.length - 1];
    if (cur && !cur.done && cur.runId) {
      const r = await getRun(cur.runId);
      if (!isTerminal(r)) {
        if (Date.now() - Date.parse(job.startedAt) > 180 * 6e4) {
          cur.done = true;
          cur.error = "Monid did not answer in time";
        } else {
          await sleep(4000);
          continue;
        }
      } else {
        cur.done = true;
        cur.costUsd = r.cost?.value ?? 0;
        cur.error = runError(r);
        await addSpend([{ kind: "monid", usd: cur.costUsd, note: `${page.name}: own posts` }]);
        if (!cur.error) {
          job.route = cur.query;
          const have = new Set(job.runs.flatMap((x) => x.items.map((i) => i.id)));
          cur.items = normalize(cur, r.output).filter((i) => !have.has(i.id));
          job.cursor = cur.items.length ? ((r.output as { data?: { nextCursor?: string } })?.data?.nextCursor) || undefined : undefined;
          const all = job.runs.flatMap((x) => x.items);
          if (all.length) keepOwn(state, all);
        }
      }
    }
    const all = job.runs.flatMap((x) => x.items);
    const last = job.runs[job.runs.length - 1];
    const fails = job.runs.filter((x) => x.error).length;
    const finished = all.length >= OWN_TARGET || (last?.done && !last.error && !job.cursor) || fails >= 6 || (job.calls ?? 0) >= 80;
    if (finished) {
      const cost = job.runs.reduce((s2, x) => s2 + x.costUsd, 0);
      job.status = all.length ? "done" : "failed";
      job.finishedAt = new Date().toISOString();
      job.message = all.length ? `Got ${all.length} of your posts` : `No posts came back: ${job.runs.find((x) => x.error)?.error ?? "empty"}`;
      finish(state, "own", job.status, job.message, cost, job.id);
      job.runs = job.runs.map((x) => ({ ...x, items: [] }));
      job.busyUntil = undefined;
      state.job = job;
      await saveState(pageId, state);
      return job.message;
    }
    if (last?.done) {
      if (last.error?.includes("rate")) await sleep(2000);
      await startOwnCall(page, job);
    }
    note = `${all.length} posts so far`;
    await saveState(pageId, state);
  }
  job.busyUntil = undefined;
  await saveState(pageId, state);
  return `Still reading your page: ${note || "waiting for Monid"}`;
}

const VIRAL_TARGET = 100;
const VIRAL_DAYS = 7;
const VIRAL_SEARCHES = 7;
const STOP = new Set("the a an and or of to in on for is are was were you your my our we i it this that with be at as if so not no do".split(" "));

/**
 * Search words for the simple viral search, with no AI: the opening words of the page's
 * viral (then most-shared) posts, then the page's keywords if there is room.
 */
function viralQueries(page: PageConfig, state: PageState): string[] {
  const out: string[] = [];
  const add = (q: string) => {
    const t = q.trim().replace(/\s+/g, " ");
    if (t && !out.some((o) => o.toLowerCase() === t.toLowerCase())) out.push(t);
  };
  // Viral posts first, then the rest by shares.
  const top = [...state.ownPosts].sort((a, b) => Number(b.viral) - Number(a.viral) || b.shares - a.shares);
  for (const p of top) {
    if (out.length >= VIRAL_SEARCHES) break;
    const words = (p.text || "").replace(/[^\p{L}\p{N}\s']/gu, " ").split(/\s+/).filter(Boolean);
    const firstLine = words.slice(0, 6);
    while (firstLine.length && STOP.has(firstLine[firstLine.length - 1].toLowerCase())) firstLine.pop();
    if (firstLine.length >= 2) add(firstLine.join(" "));
  }
  page.keywords.forEach(add);
  return out.slice(0, VIRAL_SEARCHES);
}

/** The simple search: Facebook posts from the last 7 days, ranked by shares. No AI, no choices. */
export async function startViral(pageId: string): Promise<string> {
  const { page: p0 } = await loadPage(pageId);
  if (!p0) return "unknown page";
  const st0 = await getState(pageId);
  const queries = viralQueries(p0, st0);
  if (!queries.length) return "Nothing to search for yet: press “Fetch my posts” first, or add keywords in Topics";
  const end = new Date();
  const start = new Date(Date.now() - VIRAL_DAYS * 864e5);
  const day = (d: Date) => d.toISOString().slice(0, 10);
  const specs = queries.map((q) => fbRecentSearch(q, day(start), day(end)));
  const pre = await preflight(pageId, specs.reduce((s, r) => s + r.estUsd, 0));
  if ("error" in pre) return pre.error!;
  pre.state.viralQueries = queries;
  await launch(pageId, "viral", specs, pre.state, pre.page.name);
  return `Searching Facebook for the last ${VIRAL_DAYS} days: ${queries.join(" · ")}`;
}

/** Keeps the best ~100 posts from the last 7 days, most shared first. */
async function saveViralResults(page: PageConfig, state: PageState, job: Job): Promise<string> {
  const ownIds = new Set(state.ownPosts.map((o) => o.id));
  const since = Date.now() - (VIRAL_DAYS + 1) * 864e5;
  const uniq = new Map<string, Item>();
  for (const i of job.runs.flatMap((r) => r.items)) {
    if (ownIds.has(i.id) || (!i.text && !i.image)) continue;
    if (i.postedAt && Date.parse(i.postedAt) < since) continue;
    if (!uniq.has(i.key)) uniq.set(i.key, i);
  }
  const ranked = rankItems([...uniq.values()]).sort((a, b) => b.shares - a.shares || (b.score ?? 0) - (a.score ?? 0));
  const keep = ranked.slice(0, VIRAL_TARGET);
  await saveViral(page.id, keep);
  state.viralAt = new Date().toISOString();
  const errs = job.runs.filter((r) => r.error);
  const errNote = errs.length ? ` (${errs.length} of ${job.runs.length} searches failed: ${errs[0].error?.slice(0, 120)})` : "";
  if (!keep.length && errs.length === job.runs.length) throw new Error(`All searches failed: ${errs[0].error}`);
  return `Found ${keep.length} Facebook posts from the last ${VIRAL_DAYS} days${errNote}`;
}

/** Step 1: fetch the page's own latest 50 posts (about 1 minute); the analysis runs right after. */
export async function startAnalysis(pageId: string): Promise<string> {
  const { page: p0 } = await loadPage(pageId);
  if (p0 && !p0.url.trim()) return "Add your Facebook page link first";
  const pre = await preflight(pageId, OWN_TARGET * OWN_CALL_USD + AI_EST_ANALYSIS);
  if ("error" in pre) return pre.error!;
  const { page, state } = pre;
  const jobId = `${pageId}-analyze-${Date.now().toString(36)}`;
  const startedAt = new Date().toISOString();
  // Posts fetched in the last 24 h but never analyzed (e.g. the AI step failed): reuse them, don't pay to fetch again.
  const fetchedMs = state.ownFetchedAt ? Date.parse(state.ownFetchedAt) : 0;
  const analyzedMs = state.ownAnalyzedAt ? Date.parse(state.ownAnalyzedAt) : 0;
  if (state.ownPosts.length && Date.now() - fetchedMs < 24 * 36e5 && analyzedMs < fetchedMs) {
    const reuse: RunRef = { source: "own", query: page.url, platform: "facebook", done: true, costUsd: 0, items: [] };
    state.job = { id: jobId, kind: "analyze", startedAt, status: "collecting", runs: [reuse] };
    await saveState(pageId, state);
    return `Using the ${state.ownPosts.length} posts fetched ${new Date(fetchedMs).toLocaleString()}, analyzing…`;
  }
  state.job = { id: jobId, kind: "analyze", startedAt, status: "collecting", runs: [] };
  await saveState(pageId, state);
  const ref = await fetchOwnPosts(page, jobId);
  await addSpend([{ kind: "monid", usd: ref.costUsd, note: `${page.name}: own posts (${ref.items.length})` }]);
  // Save the posts now so they show in the app even if the AI step fails.
  if (ref.items.length) keepOwn(state, ref.items);
  state.job.runs = [ref];
  await saveState(pageId, state);
  return ref.items.length ? `Got ${ref.items.length} posts, analyzing…` : `No posts came back: ${ref.error}`;
}

/** What a search round would run (shown to the user before anything is spent). */
export async function previewSearch(pageId: string) {
  const { page } = await loadPage(pageId);
  if (!page) return { runs: [], posts: 0, usd: 0, target: 0 };
  const state = await getState(pageId);
  const all = planSearch(page, state, Infinity);
  const picked = new Set(planSearch(page, state, page.searchSize).map((r) => r.key));
  return {
    target: page.searchSize,
    runs: all.map((r) => ({ key: r.key, source: r.source, platform: r.platform, query: r.query, expected: r.expected, usd: r.estUsd, on: picked.has(r.key) })),
  };
}

/** Step 2: run the searches the user ticked. Found posts wait for review. */
export async function startSearch(pageId: string, keys?: string[]): Promise<string> {
  const { page: p0 } = await loadPage(pageId);
  if (!p0) return "unknown page";
  const st0 = await getState(pageId);
  if (!st0.analysis) return "Analyze your page first";
  const specs = keys?.length ? planSearch(p0, st0, Infinity, keys) : planSearch(p0, st0, p0.searchSize);
  if (!specs.length) return "Nothing to search: add competitors or keywords";
  const pre = await preflight(pageId, specs.reduce((s, r) => s + r.estUsd, 0));
  if ("error" in pre) return pre.error!;
  await launch(pageId, "search", specs, pre.state, pre.page.name);
  return `Started ${specs.length} searches (~${specs.reduce((s, r) => s + r.expected, 0)} posts)`;
}

/** Picks up finished Monid runs; when all are in (or after a timeout) runs the next step. */
export async function collectJob(pageId: string): Promise<string> {
  const { cfg, page } = await loadPage(pageId);
  if (!page) return "unknown page";
  const state = await getState(pageId);
  const job = state.job;
  if (!job || job.status === "done" || job.status === "failed") return "nothing to collect";
  if (job.kind === "own") return stepOwn(page, pageId, 45_000);
  if (job.status === "writing" && Date.now() - Date.parse(job.startedAt) < (15 + MAX_WAIT_MIN) * 6e4) return "still working…";

  if (job.kind === "analyze" && !job.runs.length && Date.now() - Date.parse(job.startedAt) < 5 * 6e4)
    return "still fetching your posts…";

  const pending = job.runs.filter((r) => !r.done && r.runId);
  const newlyDone: RunRef[] = [];
  await pool(pending, 8, async (ref) => {
    try {
      const r = await getRun(ref.runId!);
      if (!isTerminal(r)) return;
      ref.done = true;
      ref.costUsd = r.cost?.value ?? 0;
      ref.error = runError(r);
      if (!ref.error) ref.items = normalize(ref, r.output);
      newlyDone.push(ref);
    } catch {
      /* try again on the next collect */
    }
  });
  await addSpend(newlyDone.map((r) => ({ kind: "monid" as const, usd: r.costUsd, note: `${page.name}: ${r.source} ${r.query}` })));

  const ageMin = (Date.now() - Date.parse(job.startedAt)) / 6e4;
  const stillWaiting = job.runs.filter((r) => !r.done).length;
  if (stillWaiting && ageMin < MAX_WAIT_MIN) {
    await saveState(pageId, state);
    return `waiting for ${stillWaiting} of ${job.runs.length} searches`;
  }

  const monidCost = job.runs.reduce((s, r) => s + r.costUsd, 0);
  job.status = "writing";
  await saveState(pageId, state);
  try {
    let message: string;
    let cost = monidCost;
    if (job.kind === "analyze") {
      const fetched = job.runs.flatMap((r) => r.items);
      const own = fetched.length ? analyzeOwn(fetched) : state.ownPosts;
      if (!own.length) {
        const err = job.runs.find((r) => r.error)?.error;
        throw new Error(`No posts came back from your page${err ? `: ${err}` : ". Check the page link is public."}`);
      }
      const { analysis, posts } = await analyzePage({ model: cfg.aiModel, reasoning: cfg.aiReasoning, page, posts: own });
      await addSpend([{ kind: "ai", usd: analysis.costUsd, note: `${page.name}: page analysis` }]);
      state.analysis = analysis;
      state.ownPosts = posts;
      state.ownAnalyzedAt = analysis.at;
      state.learnedQueries = analysis.searchPhrases;
      cost += analysis.costUsd;
      message = `Analyzed ${posts.length} posts (${posts.filter((p) => p.viral).length} viral)`;
    } else if (job.kind === "viral") {
      message = await saveViralResults(page, state, job);
    } else {
      message = await toReview(page, state, job);
    }
    job.status = "done";
    job.finishedAt = new Date().toISOString();
    job.message = message;
    finish(state, job.kind, "done", message, cost, job.id);
  } catch (e) {
    job.status = "failed";
    job.message = e instanceof Error ? e.message : String(e);
    finish(state, job.kind, "failed", job.message, monidCost, job.id);
  }
  job.runs = job.runs.map((r) => ({ ...r, items: [] }));
  await saveState(pageId, state);

  if (job.kind === "search" && job.status === "done" && page.autoWrite) return writeFromSelected(pageId);
  return job.message ?? job.status;
}

/** Ranks the found posts and saves them for review (nothing is written yet). */
async function toReview(page: PageConfig, state: PageState, job: Job): Promise<string> {
  const seen = new Set(state.seenKeys);
  const ownIds = new Set(state.ownPosts.map((o) => o.id));
  const uniq = new Map<string, Item>();
  for (const i of job.runs.flatMap((r) => r.items)) {
    if (ownIds.has(i.id) || seen.has(i.key) || (!i.text && !i.image)) continue;
    if (!uniq.has(i.key)) uniq.set(i.key, i);
  }
  const ranked = rankItems([...uniq.values()]);
  const keep = Math.max(30, Math.ceil(ranked.length * 0.6));
  const cands: Candidate[] = ranked.map((i, n) => ({ ...i, topic: i.query || i.source, selected: n < keep }));
  await saveCandidates(page.id, cands);
  state.reviewReadyAt = new Date().toISOString();
  const errs = job.runs.filter((r) => r.error).length;
  return `Found ${cands.length} new posts in ${new Set(cands.map((c) => c.topic)).size} topics${errs ? ` (${errs} searches failed)` : ""}. Review them, then write ideas.`;
}

/** Step 4: write ideas from the posts the user kept ticked. */
export async function writeFromSelected(pageId: string): Promise<string> {
  const { cfg, page } = await loadPage(pageId);
  if (!page) return "unknown page";
  const state = await getState(pageId);
  if (busy(state) && state.job!.status === "writing" && Date.now() - Date.parse(state.job!.startedAt) < 10 * 6e4)
    return "still working…";
  const cands = await getCandidates(pageId);
  const chosen = cands.filter((c) => c.selected);
  if (!chosen.length) return "No posts selected";

  const batches = Math.ceil(page.ideasPerDay / BATCH);
  const budget = await remainingBudget();
  const affordable = Math.max(0, Math.min(batches, Math.floor(budget.left / AI_EST_PER_BATCH)));
  if (!affordable) return `Monthly cap reached ($${budget.spent.toFixed(2)} of $${budget.cap}). Raise it in Settings.`;

  const existing = await getIdeas(page.id);
  const checker = new DupChecker([...existing.map((i) => `${i.title} ${i.imageIdea}`), ...state.ownPosts.map((p) => p.text)]);
  const avoid = existing.slice(-300).map((i) => i.title);
  const ranked = rankItems(chosen);
  const slice = Math.max(25, Math.ceil(ranked.length / affordable));
  const results = await Promise.all(
    Array.from({ length: affordable }, (_, b) => {
      const part = ranked.slice(b * slice, b * slice + slice);
      const use = part.length >= 10 ? part : ranked.slice(0, slice);
      const want = Math.min(BATCH, page.ideasPerDay - b * BATCH);
      return writeIdeas({ model: cfg.aiModel, reasoning: cfg.aiReasoning, page, count: want + 3, candidates: use, own: state.ownPosts, avoid, analysis: state.analysis }).catch(
        (e) => ({ ideas: [], searchPhrases: [] as string[], costUsd: 0, error: String(e) }),
      );
    }),
  );
  const aiCost = results.reduce((s, r) => s + r.costUsd, 0);
  await addSpend([{ kind: "ai", usd: aiCost, note: `${page.name}: ideas` }]);

  const now = new Date().toISOString();
  const fresh: Idea[] = [];
  let dups = 0;
  for (const r of results)
    for (const i of r.ideas) {
      if (fresh.length >= page.ideasPerDay) break;
      const text = `${i.title} ${i.imageIdea}`;
      if (checker.isDup(text)) {
        dups++;
        continue;
      }
      checker.add(text);
      fresh.push({ ...i, id: Math.random().toString(36).slice(2, 10), createdAt: now, status: "new" });
    }
  fresh.sort((a, b) => b.score - a.score);
  await saveIdeas(page.id, [...existing, ...fresh].slice(-4000));

  const errors = results.filter((r) => "error" in r).length;
  if (!fresh.length && errors) {
    finish(state, "write", "failed", `Writing failed: ${(results.find((r) => "error" in r) as { error: string }).error.slice(0, 200)}`, aiCost);
    await saveState(pageId, state);
    return state.lastJob!.message!;
  }
  state.seenKeys = [...state.seenKeys, ...cands.map((c) => c.key)].slice(-20000);
  state.reviewReadyAt = undefined;
  await saveCandidates(pageId, []);
  const msg = `${fresh.length} new ideas from ${chosen.length} selected posts (${dups} duplicates dropped${errors ? `, ${errors} batch errors` : ""})`;
  finish(state, "write", "done", msg, aiCost);
  await saveState(pageId, state);
  return msg;
}

/** Facebook pages matching the page's keywords, to add as competitors. */
export { findPages } from "./sources";

/**
 * The schedule: collect anything running; re-analyze weekly; otherwise search once a day
 * (found posts wait for review unless the page has auto-write on).
 */
export async function tick(): Promise<Record<string, string>> {
  const cfg = await getConfig();
  const out: Record<string, string> = {};
  for (const p of cfg.pages) {
    const r = await getRadar(p.id);
    if (r.job) out[`${p.name} radar`] = await stepRadar(p.id, 200_000);
    else if (r.watch.length && (!r.lastScanAt || Date.now() - Date.parse(r.lastScanAt) > 20 * 36e5)) out[`${p.name} radar`] = await startScan(p.id);
  }
  const today = new Date().toISOString().slice(0, 10);
  let analyzed = false; // fetching posts takes ~1-3 min: one page per schedule run
  for (const p of cfg.pages) {
    const st = await getState(p.id);
    if (busy(st)) out[p.name] = await collectJob(p.id);
    else if (!st.analysis) out[p.name] = "waiting for the first analysis (start it in the app)";
    else if (Date.now() - Date.parse(st.analysis.at) > REANALYZE_DAYS * 864e5) {
      out[p.name] = analyzed ? "re-analysis next run" : await startAnalysis(p.id);
      analyzed = true;
    }
    else if (st.reviewReadyAt && !p.autoWrite) out[p.name] = "found posts are waiting for review";
    else if (st.lastJob?.kind !== "analyze" && st.lastJob?.finishedAt.startsWith(today)) out[p.name] = "already ran today";
    else out[p.name] = await startSearch(p.id);
  }
  return out;
}
