import { get, put } from "@vercel/blob";
import type { Platform } from "./niches";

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

export interface FeedItem {
  id: string;
  platform: Platform;
  url: string;
  text: string;
  image?: string;
  video?: boolean;
  author: string;
  authorUrl?: string;
  postedAt?: string;
  likes: number;
  comments: number;
  shares: number;
  views?: number;
  /** Engagement used for ranking on its platform. */
  score: number;
  /** Facebook only: times its Page's usual. */
  times?: number;
  /** Where it was found: hashtag, subreddit, search or Page. */
  via: string;
  foundAt: string;
}

export interface NicheFeed {
  updatedAt?: string;
  items: FeedItem[];
}
export const feedPath = (slug: string) => `feed/${slug}.json`;
export const getFeed = (slug: string) => readJson<NicheFeed>(feedPath(slug), { items: [] });

export interface FbPage {
  url: string;
  name: string;
  /** Interactions of its recent posts, newest first (for the Page's usual). */
  seen: { id: string; inter: number }[];
  addedAt: string;
  /** How Pages are picked; Pages picked by an older rule are dropped and found again. */
  v?: number;
  /** Posts checked against the niche's topic words, and how many matched. */
  checked?: number;
  hits?: number;
  /** One of the niche's fixed Pages: never dropped. */
  fixed?: boolean;
}
export const PAGE_VERSION = 3;
export interface NicheState {
  pages: FbPage[];
  /** Pages dropped for being off topic, so they are not picked again. */
  dropped?: string[];
  lastFind?: string;
  lastPins?: string;
}
export const statePath = (slug: string) => `state/${slug}.json`;
export const getNicheState = async (slug: string) => {
  const st = await readJson<NicheState>(statePath(slug), { pages: [] });
  const pages = st.pages.filter((p) => p.v === PAGE_VERSION);
  if (pages.length !== st.pages.length) st.lastFind = undefined;
  return { ...st, pages };
};

export interface Spend {
  month: string;
  usd: number;
  runs: number;
}
export const monthKey = (d = new Date()) => d.toISOString().slice(0, 7);
export const getSpend = () => readJson<Spend>(`spend/${monthKey()}.json`, { month: monthKey(), usd: 0, runs: 0 });
export const saveSpend = (s: Spend) => writeJson(`spend/${s.month}.json`, s);
export const MONTHLY_CAP = Number(process.env.MONTHLY_CAP_USD || 30);
