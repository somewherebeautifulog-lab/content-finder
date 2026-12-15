import { call, pool } from "./monid";
import type { AppInfo, AppReview } from "./types";

/** How many apps per store get their bad reviews read. */
const APPS_PER_STORE = 3;
const REVIEWS_PER_APP = 40;

interface AppleRow {
  app_id?: string;
  name?: string;
  developer?: string;
  url?: string;
  icon?: string;
  rating?: number;
  rating_count?: number;
}

interface PlayItem {
  product_id?: string;
  title?: string;
  author?: string;
  link?: string;
  thumbnail?: string;
  rating?: number;
  downloads?: string;
}

const installs = (d?: string) => Number((d ?? "").replace(/[^\d]/g, "")) || 0;

/** The most-used apps for the topic on both stores, with their 1-3 star reviews. */
export async function findApps(topic: string, key: string): Promise<{ apps: AppInfo[]; costUsd: number; failed: number }> {
  let costUsd = 0;
  let failed = 0;

  const [apple, play] = await Promise.all([
    call({ provider: "crawl4ai", endpoint: "/app-store/search", input: { body: { query: topic, limit: 15 } }, maxCost: 0.001, key: `${key}-as` }),
    call({ provider: "litescrape", endpoint: "/google-play/apps", input: { queryParams: { q: topic } }, maxCost: 0.001, key: `${key}-gs` }),
  ]);
  costUsd += apple.costUsd + play.costUsd;
  if (!apple.ok) failed++;
  if (!play.ok) failed++;

  const appleRows = ((apple.output as { rows?: AppleRow[] })?.rows ?? []) as AppleRow[];
  const appleApps: AppInfo[] = appleRows
    .filter((a) => a.app_id && a.name)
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

  const groups = ((play.output as { organic_results?: { items?: PlayItem[] }[] })?.organic_results ?? []) as { items?: PlayItem[] }[];
  const playItems = groups.flatMap((g) => g.items ?? []);
  const seen = new Set<string>();
  const playApps: AppInfo[] = playItems
    .filter((a) => a.product_id && a.title && !seen.has(a.product_id) && seen.add(a.product_id))
    .sort((a, b) => installs(b.downloads) - installs(a.downloads))
    .slice(0, APPS_PER_STORE)
    .map((a) => ({
      store: "google" as const,
      id: a.product_id!,
      name: a.title!,
      developer: a.author ?? "",
      url: a.link ?? `https://play.google.com/store/apps/details?id=${a.product_id}`,
      icon: a.thumbnail,
      rating: Math.round((a.rating ?? 0) * 10) / 10,
      downloads: a.downloads,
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

interface AppleReviewRaw {
  id?: string;
  rating?: number;
  title?: string;
  text?: string;
  review_date?: string;
  author?: { name?: string };
}

/** Apple has no star filter: read the most helpful and newest pages and keep 1-3 stars. */
async function appleReviews(id: string, key: string): Promise<{ reviews: AppReview[]; costUsd: number; failed: number }> {
  const pages: { sort: string; page: number }[] = [
    { sort: "mosthelpful", page: 1 },
    { sort: "mosthelpful", page: 2 },
    { sort: "mosthelpful", page: 3 },
    { sort: "mostrecent", page: 1 },
    { sort: "mostrecent", page: 2 },
  ];
  let costUsd = 0;
  let failed = 0;
  const byId = new Map<string, AppReview>();
  await pool(pages, 5, async (p) => {
    const r = await call({
      provider: "litescrape",
      endpoint: "/app-store/reviews",
      input: { queryParams: { product_id: id, country: "us", sort: p.sort, page: p.page } },
      maxCost: 0.001,
      key: `${key}-${p.sort}-${p.page}`,
    });
    costUsd += r.costUsd;
    if (!r.ok) { failed++; return; }
    for (const x of ((r.output as { reviews?: AppleReviewRaw[] })?.reviews ?? []) as AppleReviewRaw[]) {
      if (!x.id || !x.text || (x.rating ?? 5) > 3) continue;
      byId.set(x.id, {
        id: x.id,
        rating: x.rating ?? 0,
        title: x.title ?? "",
        text: x.text.slice(0, 1500),
        date: x.review_date ?? "",
        author: x.author?.name ?? "",
      });
    }
  });
  return { reviews: [...byId.values()].sort((a, b) => a.rating - b.rating).slice(0, REVIEWS_PER_APP), costUsd, failed };
}

interface PlayReviewRaw {
  id?: string;
  rating?: number;
  snippet?: string;
  title?: string;
  iso_date?: string;
  likes?: number;
}

/** Google Play filters by star: read 1-star and 2-star reviews, most relevant first. */
async function playReviews(id: string, key: string): Promise<{ reviews: AppReview[]; costUsd: number; failed: number }> {
  let costUsd = 0;
  let failed = 0;
  const out: AppReview[] = [];
  await pool([1, 2], 2, async (stars) => {
    const r = await call({
      provider: "litescrape",
      endpoint: "/google-play/reviews",
      input: { queryParams: { product_id: id, rating: stars, sort_by: 1, num: stars === 1 ? 30 : 20 } },
      maxCost: 0.001,
      key: `${key}-${stars}`,
    });
    costUsd += r.costUsd;
    if (!r.ok) { failed++; return; }
    for (const x of ((r.output as { reviews?: PlayReviewRaw[] })?.reviews ?? []) as PlayReviewRaw[]) {
      if (!x.id || !x.snippet) continue;
      // On Google Play `title` is the reviewer's name.
      out.push({ id: x.id, rating: x.rating ?? stars, title: "", text: x.snippet.slice(0, 1500), date: x.iso_date ?? "", author: x.title ?? "" });
    }
  });
  return { reviews: out.slice(0, REVIEWS_PER_APP), costUsd, failed };
}
