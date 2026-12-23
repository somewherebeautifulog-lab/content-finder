import { analyze, analyzeHumor } from "./analyze";
import { findApps } from "./apps";
import { readComments, searchReddit } from "./reddit";
import { addSpend, capLeft, getHunt, saveHunt } from "./store";
import type { Hunt, HuntMode, StepName } from "./types";

export const STEPS: StepName[] = ["reddit", "comments", "apps", "analyze"];

/** Rough cost of each step, checked against the monthly cap before it runs. */
const EST: Record<StepName, number> = { reddit: 0.006, comments: 0.01, apps: 0.01, analyze: 0.35 };

export const COMMENT_POSTS = 15;

export function newHunt(topic: string, subreddits: string[], useReddit: boolean, useApps: boolean, mode: HuntMode = "ideas"): Hunt {
  const humor = mode === "humor";
  if (humor) {
    useReddit = true;
    useApps = false; // app reviews hold no jokes
  }
  return {
    mode,
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    topic: topic.trim().slice(0, 80),
    subreddits: subreddits.map((s) => s.trim().replace(/^\/?r\//i, "")).filter((s) => /^[A-Za-z0-9_]{2,21}$/.test(s)).slice(0, 8),
    createdAt: new Date().toISOString(),
    steps: {
      reddit: useReddit ? "todo" : "skip",
      comments: useReddit ? "todo" : "skip",
      apps: useApps ? "todo" : "skip",
      analyze: "todo",
    },
    stepNotes: {},
    posts: [],
    apps: [],
    problems: [],
    costUsd: 0,
  };
}

/** Runs one step of a hunt and saves it. Each step fits well inside one request. */
export async function runStep(id: string, step: StepName): Promise<Hunt> {
  const h = await getHunt(id);
  if (!h) throw new Error("Hunt not found");
  if (step === "analyze" && !process.env.ANTHROPIC_API_KEY) {
    h.steps.analyze = "skip";
    h.stepNotes.analyze = "No Anthropic key: download the results below and send them to Claude in chat";
    await saveHunt(h);
    return h;
  }
  if ((await capLeft()) < EST[step]) {
    h.steps[step] = "error";
    h.stepNotes[step] = "Monthly spending limit reached (MONTHLY_CAP_USD)";
    await saveHunt(h);
    return h;
  }
  const key = `${h.id}-${step}-${Date.now().toString(36)}`;
  let monid = 0;
  let claude = 0;
  try {
    if (step === "reddit") {
      const r = await searchReddit(h.topic, h.subreddits, key, h.mode === "humor");
      monid = r.costUsd;
      h.posts = r.posts;
      h.stepNotes.reddit = `${r.posts.length} posts from the last 12 months${r.failed ? ` · ${r.failed} searches failed` : ""}`;
    } else if (step === "comments") {
      const r = await readComments(h.posts, COMMENT_POSTS, key);
      monid = r.costUsd;
      h.stepNotes.comments = `Read the comments of ${r.read} posts${r.failed ? ` · ${r.failed} failed` : ""}`;
    } else if (step === "apps") {
      const r = await findApps(h.topic, key);
      monid = r.costUsd;
      h.apps = r.apps;
      const n = r.apps.reduce((s, a) => s + a.reviews.length, 0);
      h.stepNotes.apps = `${r.apps.length} apps, ${n} bad reviews${r.failed ? ` · ${r.failed} requests failed` : ""}`;
    } else if (h.mode === "humor") {
      const saved = new Set((h.jokes ?? []).filter((j) => j.saved).map((j) => j.theme));
      const r = await analyzeHumor(h);
      claude = r.costUsd;
      h.summary = r.summary;
      h.jokes = r.jokes.map((j) => ({ ...j, saved: saved.has(j.theme) || undefined }));
      h.stepNotes.analyze = `${r.jokes.length} running jokes, ${r.jokes.reduce((s, j) => s + j.lines.length, 0)} shirt and quote lines`;
    } else {
      const saved = new Set(h.problems.filter((p) => p.saved).map((p) => p.title));
      const r = await analyze(h);
      claude = r.costUsd;
      h.summary = r.summary;
      h.problems = r.problems.map((p) => ({ ...p, saved: saved.has(p.title) || undefined }));
      h.stepNotes.analyze = `${r.problems.length} problems, ${r.problems.filter((p) => p.people >= 3).length} described by 3+ people`;
    }
    h.steps[step] = "done";
  } catch (e) {
    h.steps[step] = "error";
    h.stepNotes[step] = e instanceof Error ? e.message : String(e);
  }
  h.costUsd += monid + claude;
  await Promise.all([saveHunt(h), addSpend(monid, claude)]);
  return h;
}
