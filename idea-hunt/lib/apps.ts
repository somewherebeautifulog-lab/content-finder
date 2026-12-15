import { call, pool } from "./monid";
import type { AppInfo, AppReview } from "./types";

/** How many apps per store get their bad reviews read. */
const APPS_PER_STORE = 3;
const REVIEWS_PER_APP = 40;

/** Google Play's game categories (Apple puts games under "Games"). */
const GAME_CATEGORY = /game|action|adventure|arcade|board|card|casino|casual|educational games|music games|puzzle|racing|role playing|simulation|sports games|strategy|trivia|word/i;

interface AppleRow {
  app_id?: string;
  name?: string;
  developer?: string;
  url?: string;
  icon?: string;
  rating?: number | null;
  rating_count?: number;
  category?: string;
  categories?: string[];
}

interface PlayItem {
  appId?: string;
  title?: string;
  developer?: string;
  url?: string;
  image?: string;
  rating?: number;
  installs?: string;
  category?: string;
}

const installs = (d?: string) => Number((d ?? "").replace(/[^\d]/g, "")) || 0;

/** The most-used apps (not games) for the topic on both stores, with their 1-3 star reviews. */
export async function findApps(topic: string, key: string): Promise<{ apps: AppInfo[]; costUsd: number; failed: number }> {
  let costUsd = 0;
  let failed = 0;

  const [apple, play] = await Promise.all([
    call({ provider: "crawl4ai", endpoint: "/app-store/search", input: { body: { query: topic, limit: 25 } }, maxCost: 0.001, key: `${key}-as` }),
    call({ provider: "anyapi", endpoint: "/playstore.search", input: { body: { query: topic, limit: 30, max_cost_usd: 0.001 } }, maxCost: 0.0015, key: `${key}-gs` }),
  ]);
  costUsd += apple.costUsd + play.costUsd;
  if (!apple.ok) failed++;
  if (!play.ok) failed++;

  const appleRows = ((apple.output as { rows?: AppleRow[] })?.rows ?? []) as AppleRow[];
  const appleApps: AppInfo[] = appleRows
    .filter((a) => a.app_id && a.name && a.category !== "Games" && !(a.categories ?? []).includes("Games"))
    .sort((a, b) => (b.rating_count ?? 0) - (a.rating_count ?? 0))
    .slice(0, APPS_PER_STORE)
    .map((a) => ({
      store: "apple" as const,
      id: a.app_id!,
      name: a.name!,
      developer: a.developer ?? "",
      url: a.url ?? `https://apps.apple.com/app/id${a.app_id}`,
      icon: a.icon,
      rating: Math.round((a.rating ?? 0) * 10) / 10,
      ratingCount: a.rating_count,
      reviews: [],
    }));

  const playItems = ((play.output as { data?: { items?: PlayItem[]; featuredApps?: PlayItem[] } })?.data) ?? {};
  const seen = new Set<string>();
  const playApps: AppInfo[] = [...(playItems.featuredApps ?? []), ...(playItems.items ?? [])]
    .filter((a) => a.appId && a.title && !GAME_CATEGORY.test(a.category ?? "") && !seen.has(a.appId) && seen.add(a.appId))
    .sort((a, b) => installs(b.installs) - installs(a.installs))
    .slice(0, APPS_PER_STORE)
    .map((a) => ({
      store: "google" as const,
      id: a.appId!,
      name: a.title!,
      developer: a.developer ?? "",
      url: a.url ?? `https://play.google.com/store/apps/details?id=${a.appId}`,
      icon: a.image,
      rating: Math.round((a.rating ?? 0) * 10) / 10,
      downloads: a.installs,
      reviews: [],
    }));

  const apps = [...appleApps, ...playApps];
  await pool(apps, 3, async (app, i) => {
    const r = app.store === "apple" ? await appleReviews(app.id, `${key}-a${i}`) : await playReviews(app.id, `${key}-g${i}`);
    costUsd += r.costUsd;
    failed += r.failed;
    app.reviews = r.reviews;
  });
  return { apps, costUsd, failed };
}

interface ReviewRaw {
  id?: string;
  rating?: number;
  title?: string;
  text?: string;
  author?: string;
  createdUtc?: number;
}

const toReview = (x: ReviewRaw): AppReview => ({
  id: x.id!,
  rating: x.rating ?? 0,
  title: x.title ?? "",
  text: x.text!.slice(0, 1500),
  date: x.createdUtc ? new Date(x.createdUtc * 1000).toISOString().slice(0, 10) : "",
  author: x.author ?? "",
});

/** Apple has no star filter: read the newest pages (about 50 reviews each) and keep 1-3 stars. */
async function appleReviews(id: string, key: string): Promise<{ reviews: AppReview[]; costUsd: number; failed: number }> {
  let costUsd = 0;
  let failed = 0;
  const byId = new Map<string, AppReview>();
  let cursor: string | undefined;
  for (let page = 0; page < 3 && byId.size < REVIEWS_PER_APP; page++) {
    const r = await call({
      provider: "anyapi",
      endpoint: "/appstore.reviews",
      input: { body: { appId: id, country: "us", limit: 100, ...(cursor ? { cursor } : {}), max_cost_usd: 0.0012 } },
      maxCost: 0.002,
      key: `${key}-${page}`,
    });
    costUsd += r.costUsd;
    if (!r.ok) { failed++; break; }
    const data = (r.output as { data?: { items?: ReviewRaw[]; nextCursor?: string | null } })?.data;
    for (const x of data?.items ?? []) {
      if (x.id && x.text && (x.rating ?? 5) <= 3) byId.set(x.id, toReview(x));
    }
    cursor = data?.nextCursor ?? undefined;
    if (!cursor) break;
  }
  return { reviews: [...byId.values()].sort((a, b) => a.rating - b.rating).slice(0, REVIEWS_PER_APP), costUsd, failed };
}

/** Google Play: read 100 reviews (most relevant first) and keep the 1-3 star ones. A star filter costs 4x more. */
async function playReviews(id: string, key: string): Promise<{ reviews: AppReview[]; costUsd: number; failed: number }> {
  const r = await call({
    provider: "anyapi",
    endpoint: "/playstore.reviews",
    input: { body: { appId: id, limit: 100, max_cost_usd: 0.0012 } },
    maxCost: 0.002,
    key,
  });
  if (!r.ok) return { reviews: [], costUsd: r.costUsd, failed: 1 };
  const reviews = ((r.output as { data?: { items?: ReviewRaw[] } })?.data?.items ?? [])
    .filter((x) => x.id && x.text && (x.rating ?? 5) <= 3)
    .map(toReview)
    .sort((a, b) => a.rating - b.rating)
    .slice(0, REVIEWS_PER_APP);
  return { reviews, costUsd: r.costUsd, failed: 0 };
}
