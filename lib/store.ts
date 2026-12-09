import { get, put } from "@vercel/blob";
import type { AppConfig, Candidate, Idea, Item, MonthSpend, PageConfig, PageState, SpendEntry } from "./types";

/**
 * All app data lives in a private Vercel Blob store as small JSON files.
 * Data changes never touch git, so they never trigger a deployment.
 */

export async function readJson<T>(path: string, fallback: T): Promise<T> {
  try {
    const res = await get(path, { access: "private", useCache: false });
    if (!res || !res.stream) return fallback;
    const text = await new Response(res.stream).text();
    return JSON.parse(text) as T;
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

export const DEFAULT_SOURCES = {
  fbCompetitors: true,
  fbKeywords: true,
  instagram: true,
  pinterest: true,
  reddit: true,
  x: true,
  similar: true,
};

export function newPage(name = "My page"): PageConfig {
  return {
    id: Math.random().toString(36).slice(2, 8),
    name,
    url: "",
    postsPerDay: 10,
    ideasPerDay: 50,
    searchSize: 150,
    autoWrite: false,
    competitors: [],
    keywords: [],
    voiceNotes: "",
    sources: { ...DEFAULT_SOURCES },
  };
}

const DEFAULT_CONFIG: AppConfig = {
  monthlyCapUsd: 20,
  aiModel: process.env.AI_MODEL || "claude-opus-5-5",
  aiReasoning: "high",
  pages: [],
};

export async function getConfig(): Promise<AppConfig> {
  const cfg = { ...DEFAULT_CONFIG, ...(await readJson<Partial<AppConfig>>("config.json", DEFAULT_CONFIG)) } as AppConfig;
  // The first version defaulted to Sonnet 5.5; the owner chose Opus 5.5 (high reasoning) instead.
  if (cfg.aiModel === "anthropic/claude-sonnet-5.5") cfg.aiModel = DEFAULT_CONFIG.aiModel;
  // Calls now go straight to Anthropic, which names models "claude-opus-5-5".
  cfg.aiModel = cfg.aiModel.replace(/^anthropic\//, "").replace(/(\d)\.(\d)/g, "$1-$2");
  cfg.pages = cfg.pages.map((p) => ({ ...newPage(), ...p, sources: { ...DEFAULT_SOURCES, ...p.sources } }));
  return cfg;
}
export const saveConfig = (cfg: AppConfig) => writeJson("config.json", cfg);

const EMPTY_STATE: PageState = { ownPosts: [], learnedQueries: [], seenKeys: [] };
export const getState = (pageId: string) => readJson<PageState>(`pages/${pageId}/state.json`, { ...EMPTY_STATE });
export const saveState = (pageId: string, s: PageState) => writeJson(`pages/${pageId}/state.json`, s);

export const getCandidates = (pageId: string) => readJson<Candidate[]>(`pages/${pageId}/candidates.json`, []);
export const saveCandidates = (pageId: string, c: Candidate[]) => writeJson(`pages/${pageId}/candidates.json`, c);

/** Posts from the simple "Find viral posts" search (no AI), best first. */
export const getViral = (pageId: string) => readJson<Item[]>(`pages/${pageId}/viral.json`, []);
export const saveViral = (pageId: string, items: Item[]) => writeJson(`pages/${pageId}/viral.json`, items);

export const getIdeas = (pageId: string) => readJson<Idea[]>(`pages/${pageId}/ideas.json`, []);
export const saveIdeas = (pageId: string, ideas: Idea[]) => writeJson(`pages/${pageId}/ideas.json`, ideas);

export function monthKey(d = new Date()) {
  return d.toISOString().slice(0, 7);
}
export const getSpend = (month = monthKey()) =>
  readJson<MonthSpend>(`spend/${month}.json`, { month, totalUsd: 0, entries: [] });

export async function addSpend(entries: Omit<SpendEntry, "at">[]) {
  const real = entries.filter((e) => e.usd > 0);
  if (!real.length) return;
  const s = await getSpend();
  const at = new Date().toISOString();
  for (const e of real) {
    s.entries.push({ ...e, at });
    s.totalUsd = Math.round((s.totalUsd + e.usd) * 1e6) / 1e6;
  }
  s.entries = s.entries.slice(-2000);
  await writeJson(`spend/${s.month}.json`, s);
}
