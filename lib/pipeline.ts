import { addSpend, getConfig, getIdeas, getSpend, getState, saveIdeas, saveState } from "./store";
import { getRun, isTerminal, runError, startRun } from "./monid";
import { normalize, planRuns } from "./sources";
import { analyzeOwn, rankItems } from "./score";
import { DupChecker } from "./dedupe";
import { writeIdeas } from "./ideas";
import type { Idea, Item, Job, PageConfig, RunRef } from "./types";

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

/** Step 1: start every Monid search for a page. Cheap and quick; results are collected later. */
export async function startJob(pageId: string, force = false): Promise<string> {
  const cfg = await getConfig();
  const page = cfg.pages.find((p) => p.id === pageId);
  if (!page) return "unknown page";
  if (!process.env.MONID_API_KEY) return "MONID_API_KEY is missing: add it in Vercel → Project → Settings → Environment Variables";
  const state = await getState(pageId);

  if (state.job && state.job.status !== "done" && state.job.status !== "failed") {
    const ageMin = (Date.now() - Date.parse(state.job.startedAt)) / 6e4;
    if (ageMin < 120 && !force) return "a run is already in progress";
  }
  const today = new Date().toISOString().slice(0, 10);
  if (!force && state.lastJob?.finishedAt?.startsWith(today) && state.lastJob.status === "done")
    return "already ran today";

  const specs = planRuns(page, state);
  if (!specs.length) return "nothing to search: add your page URL, competitors or keywords in Settings";

  const est = specs.reduce((s, r) => s + r.estUsd, 0) + Math.ceil(page.ideasPerDay / BATCH) * AI_EST_PER_BATCH;
  const budget = await remainingBudget();
  if (est > budget.left) {
    const msg = `Monthly cap reached: $${budget.spent.toFixed(2)} of $${budget.cap} spent, today's run needs ~$${est.toFixed(2)}`;
    state.lastJob = { id: "cap", finishedAt: new Date().toISOString(), status: "skipped", message: msg, ideas: 0, costUsd: 0 };
    await saveState(pageId, state);
    return msg;
  }

  const jobId = `${pageId}-${Date.now().toString(36)}`;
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

  await addSpend(runs.filter((r) => r.done).map((r) => ({ kind: "monid" as const, usd: r.costUsd, note: `${page.name}: ${r.source} ${r.query}` })));
  state.job = { id: jobId, startedAt: new Date().toISOString(), status: "collecting", runs };
  await saveState(pageId, state);
  return `started ${runs.length} searches`;
}

/** Step 2: pick up finished searches; once all are in (or after a timeout) rank and write ideas. */
export async function collectJob(pageId: string): Promise<string> {
  const cfg = await getConfig();
  const page = cfg.pages.find((p) => p.id === pageId);
  if (!page) return "unknown page";
  const state = await getState(pageId);
  const job = state.job;
  if (!job || job.status === "done" || job.status === "failed") return "nothing to collect";
  if (job.status === "writing" && Date.now() - Date.parse(job.startedAt) < 15 * 6e4 + MAX_WAIT_MIN * 6e4)
    return "ideas are being written";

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

  job.status = "writing";
  await saveState(pageId, state);
  try {
    const result = await finishJob(page, state, job);
    job.status = "done";
    job.finishedAt = new Date().toISOString();
    job.message = result.message;
    state.lastJob = {
      id: job.id,
      finishedAt: job.finishedAt,
      status: "done",
      message: result.message,
      ideas: result.added,
      costUsd: job.runs.reduce((s, r) => s + r.costUsd, 0) + result.aiCost,
    };
  } catch (e) {
    job.status = "failed";
    job.message = e instanceof Error ? e.message : String(e);
    state.lastJob = { id: job.id, finishedAt: new Date().toISOString(), status: "failed", message: job.message, ideas: 0, costUsd: 0 };
  }
  // Keep the stored job small: drop raw items once used.
  job.runs = job.runs.map((r) => ({ ...r, items: [] }));
  await saveState(pageId, state);
  return job.message ?? job.status;
}

async function finishJob(page: PageConfig, state: Awaited<ReturnType<typeof getState>>, job: Job) {
  const all = job.runs.flatMap((r) => r.items);

  // 1) Own page: share-ratio analysis.
  const own = all.filter((i) => i.source === "own");
  if (own.length) {
    state.ownPosts = analyzeOwn(own);
    state.ownAnalyzedAt = new Date().toISOString();
  }

  // 2) Everything else: unique, unseen, ranked by numbers.
  const seen = new Set(state.seenKeys);
  const ownIds = new Set(own.map((o) => o.id));
  const uniq = new Map<string, Item>();
  for (const i of all) {
    if (i.source === "own" || ownIds.has(i.id) || seen.has(i.key)) continue;
    if (!i.text && !i.image) continue;
    if (!uniq.has(i.key)) uniq.set(i.key, i);
  }
  const ranked = rankItems([...uniq.values()]).slice(0, 160);
  if (!ranked.length) return { added: 0, aiCost: 0, message: "No new posts found today (all searches empty or already used)" };

  // 3) Write ideas in parallel batches, each from a different slice of the ranking.
  const existing = await getIdeas(page.id);
  const checker = new DupChecker([
    ...existing.map((i) => `${i.title} ${i.imageIdea}`),
    ...state.ownPosts.map((p) => p.text),
  ]);
  const avoid = existing.slice(-300).map((i) => i.title);
  const cfg = await getConfig();
  const batches = Math.ceil(page.ideasPerDay / BATCH);
  const budget = await remainingBudget();
  const affordable = Math.max(0, Math.min(batches, Math.floor(budget.left / AI_EST_PER_BATCH)));
  if (!affordable) return { added: 0, aiCost: 0, message: "Monthly cap reached before writing ideas" };

  const slice = Math.max(30, Math.ceil(ranked.length / affordable));
  const results = await Promise.all(
    Array.from({ length: affordable }, (_, b) => {
      const cands = ranked.slice(b * slice, b * slice + slice);
      const pool = cands.length >= 10 ? cands : ranked.slice(0, slice);
      const want = Math.min(BATCH, page.ideasPerDay - b * BATCH);
      return writeIdeas({ model: cfg.aiModel, reasoning: cfg.aiReasoning, page, count: want + 3, candidates: pool, own: state.ownPosts, avoid }).catch(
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

  const phrases = results.flatMap((r) => r.searchPhrases).filter(Boolean);
  if (phrases.length) state.learnedQueries = [...new Set(phrases)].slice(0, 4);
  state.seenKeys = [...state.seenKeys, ...ranked.slice(0, affordable * slice).map((i) => i.key)].slice(-20000);

  const errors = results.filter((r) => "error" in r).length;
  return {
    added: fresh.length,
    aiCost,
    message: `${fresh.length} new ideas from ${ranked.length} ranked posts (${dups} duplicates dropped${errors ? `, ${errors} batch errors` : ""})`,
  };
}

/** Used by the schedule: start every page that hasn't run today, and collect any page that is waiting. */
export async function tick(): Promise<Record<string, string>> {
  const cfg = await getConfig();
  const out: Record<string, string> = {};
  for (const p of cfg.pages) {
    const st = await getState(p.id);
    out[p.name] = st.job && (st.job.status === "collecting" || st.job.status === "writing") ? await collectJob(p.id) : await startJob(p.id);
  }
  return out;
}
