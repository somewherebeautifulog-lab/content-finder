import { get, put, del } from "@vercel/blob";
import type { Hunt, HuntSummary } from "./types";

/** All data lives in a private Vercel Blob store as small JSON files. */
export async function readJson<T>(path: string, fallback: T): Promise<T> {
  try {
    const res = await get(path, { access: "private", useCache: false });
    if (!res || !res.stream) return fallback;
    return JSON.parse(await new Response(res.stream).text()) as T;
  } catch (err) {
    if (err instanceof Error && /not.?found/i.test(err.name + err.message)) return fallback;
    throw err;
  }
}

export async function writeJson(path: string, value: unknown): Promise<void> {
  await put(path, JSON.stringify(value), {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
    cacheControlMaxAge: 60,
  });
}

const huntPath = (id: string) => `hunts/${id}.json`;
const INDEX = "hunts/index.json";

export const getHunt = (id: string) => readJson<Hunt | null>(huntPath(id), null);
export const listHunts = () => readJson<HuntSummary[]>(INDEX, []);

export function summarize(h: Hunt): HuntSummary {
  const best = [...h.problems].sort((a, b) => b.people - a.people || b.score - a.score)[0];
  return {
    id: h.id,
    topic: h.topic,
    createdAt: h.createdAt,
    costUsd: h.costUsd,
    posts: h.posts.length,
    apps: h.apps.length,
    problems: h.mode === "humor" ? (h.jokes ?? []).length : h.problems.length,
    top: h.mode === "humor" ? `😂 ${h.jokes?.[0]?.theme ?? "humor hunt"}` : best?.title,
    humor: h.mode === "humor" || undefined,
    done: Object.values(h.steps).every((s) => s === "done" || s === "skip" || s === "error"),
  };
}

export async function saveHunt(h: Hunt): Promise<void> {
  await writeJson(huntPath(h.id), h);
  const list = await listHunts();
  const next = [summarize(h), ...list.filter((x) => x.id !== h.id)].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  await writeJson(INDEX, next);
}

export async function deleteHunt(id: string): Promise<void> {
  const list = await listHunts();
  await writeJson(INDEX, list.filter((x) => x.id !== id));
  try {
    await del(huntPath(id));
  } catch {
    /* already gone */
  }
}

/* ---- Spending: one file per month, checked against MONTHLY_CAP_USD. ---- */

const month = () => new Date().toISOString().slice(0, 7);
const spendPath = (m: string) => `spend/${m}.json`;

export interface MonthSpend {
  month: string;
  totalUsd: number;
  monidUsd: number;
  claudeUsd: number;
}

export const capUsd = () => Number(process.env.MONTHLY_CAP_USD) || 15;

export async function getSpend(): Promise<MonthSpend> {
  const m = month();
  return readJson<MonthSpend>(spendPath(m), { month: m, totalUsd: 0, monidUsd: 0, claudeUsd: 0 });
}

export async function addSpend(monidUsd: number, claudeUsd: number): Promise<void> {
  if (!monidUsd && !claudeUsd) return;
  const s = await getSpend();
  s.monidUsd += monidUsd;
  s.claudeUsd += claudeUsd;
  s.totalUsd = s.monidUsd + s.claudeUsd;
  await writeJson(spendPath(s.month), s);
}

export async function capLeft(): Promise<number> {
  return capUsd() - (await getSpend()).totalUsd;
}
