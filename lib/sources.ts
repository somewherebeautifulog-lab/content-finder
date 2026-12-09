import type { Item, PageConfig, PageState, Platform, RunRef, SourceKey } from "./types";
import { startRun } from "./monid";

/** One Monid call we plan to make. */
export interface RunSpec {
  /** Stable id of this search, e.g. "pinterest|cozy living room" */
  key: string;
  source: SourceKey | "own";
  platform: Platform;
  query: string;
  provider: string;
  endpoint: string;
  input: { body?: object; queryParams?: object };
  /** How many posts it usually returns. */
  expected: number;
  /** Rough expected cost, used for the monthly cap check. */
  estUsd: number;
  /** Hard ceiling passed to Monid. */
  maxCost: number;
}

export function fbUrl(v: string): string {
  const s = v.trim();
  if (/^https?:\/\//i.test(s)) return s;
  return `https://www.facebook.com/${s.replace(/^@/, "").replace(/^(www\.)?facebook\.com\//i, "")}`;
}

const fbPosts = (source: RunSpec["source"], url: string, limit: number): RunSpec => ({
  key: `${source}|${url}`,
  source,
  platform: "facebook",
  query: url,
  provider: "everyinfra",
  endpoint: "/facebook/user_posts",
  input: { body: { url: fbUrl(url), limit } },
  expected: limit,
  estUsd: Math.ceil(limit / 10) * 0.002778,
  maxCost: Math.ceil(limit / 10) * 0.002778 + 0.005,
});

const fbSearch = (source: SourceKey, q: string): RunSpec => ({
  key: `${source}|fb|${q}`,
  source,
  platform: "facebook",
  query: q,
  provider: "everyinfra",
  endpoint: "/facebook/search",
  input: { body: { keyword: q, content_type: "most_popular", limit: 10 } },
  expected: 10,
  estUsd: 0.016,
  maxCost: 0.02,
});

const pinSearch = (source: SourceKey, q: string): RunSpec => ({
  key: `${source}|pin|${q}`,
  source,
  platform: "pinterest",
  query: q,
  provider: "everyinfra",
  endpoint: "/pinterest/search",
  input: { body: { keyword: q, limit: 20 } },
  expected: 20,
  estUsd: 0.0014,
  maxCost: 0.005,
});

/** Facebook post search limited to a date range (AnyAPI, about 20 posts per call). */
export const fbRecentSearch = (q: string, startDate: string, endDate: string): RunSpec => ({
  key: `viral|fb|${q}`,
  source: "fbKeywords",
  platform: "facebook",
  query: q,
  provider: "anyapi",
  endpoint: "/facebook.search_posts",
  input: { body: { query: q, route: "dolphin", limit: 20, startDate, endDate, max_cost_usd: 0.02 } },
  expected: 20,
  estUsd: 0.016,
  maxCost: 0.021,
});

/** Every search this page could run, grouped by source, best sources first. */
export function allSearches(page: PageConfig, state: PageState): RunSpec[][] {
  const s = page.sources;
  const kws = page.keywords.map((k) => k.trim()).filter(Boolean);
  const groups: RunSpec[][] = [];
  if (s.fbCompetitors) groups.push(page.competitors.filter(Boolean).map((c) => fbPosts("fbCompetitors", c, 20)));
  if (s.similar) groups.push(state.learnedQueries.slice(0, 4).flatMap((q) => [fbSearch("similar", q), pinSearch("similar", q)]));
  if (s.fbKeywords) groups.push(kws.map((k) => fbSearch("fbKeywords", k)));
  if (s.pinterest) groups.push(kws.map((k) => pinSearch("pinterest", k)));
  if (s.instagram)
    groups.push(
      kws.map((k) => ({
        key: `instagram|${k}`,
        source: "instagram" as const,
        platform: "instagram" as const,
        query: k,
        provider: "litescrape",
        endpoint: "/instagram/search-popular",
        input: { queryParams: { query: k } },
        expected: 12,
        estUsd: 0.00015,
        maxCost: 0.005,
      })),
    );
  if (s.reddit)
    groups.push(
      kws.map((k) => ({
        key: `reddit|${k}`,
        source: "reddit" as const,
        platform: "reddit" as const,
        query: k,
        provider: "anyapi",
        endpoint: "/reddit.search",
        input: { body: { query: k, sort: "top", timeframe: "month" } },
        expected: 15,
        estUsd: 0.0012,
        maxCost: 0.005,
      })),
    );
  if (s.x)
    groups.push(
      kws.map((k) => ({
        key: `x|${k}`,
        source: "x" as const,
        platform: "x" as const,
        query: k,
        provider: "anyapi",
        endpoint: "/twitter.search",
        input: { body: { query: `${k} filter:images -filter:replies`, queryType: "Top" } },
        expected: 20,
        estUsd: 0.0021,
        maxCost: 0.005,
      })),
    );
  return groups.filter((g) => g.length);
}

/**
 * Picks searches round-robin across sources until about `target` posts are expected,
 * so a small batch still covers every source. `only` limits it to chosen search keys.
 */
export function planSearch(page: PageConfig, state: PageState, target: number, only?: string[]): RunSpec[] {
  const groups = allSearches(page, state).map((g) => (only ? g.filter((r) => only.includes(r.key)) : g));
  const out: RunSpec[] = [];
  let total = 0;
  for (let round = 0; total < target; round++) {
    let added = false;
    for (const g of groups) {
      if (round < g.length && total < target) {
        out.push(g[round]);
        total += g[round].expected;
        added = true;
      }
    }
    if (!added) break;
  }
  return out;
}

// ---------- normalizing provider output ----------

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

function num(v: unknown): number {
  if (typeof v === "number" && isFinite(v)) return v;
  if (typeof v === "string") {
    const m = v.trim().match(/^([\d.,]+)\s*([kmb])?/i);
    if (!m) return 0;
    const n = parseFloat(m[1].replace(/,/g, ""));
    const mult = { k: 1e3, m: 1e6, b: 1e9 }[(m[2] || "").toLowerCase() as "k"] || 1;
    return isFinite(n) ? n * mult : 0;
  }
  if (isObj(v) && "count" in v) return num(v.count);
  return 0;
}

function pick(o: Obj, ...keys: string[]): unknown {
  for (const k of keys) {
    const parts = k.split(".");
    let cur: unknown = o;
    for (const p of parts) cur = isObj(cur) ? cur[p] : undefined;
    if (cur !== undefined && cur !== null && cur !== "") return cur;
  }
  return undefined;
}

function findArray(output: unknown, depth = 0): Obj[] {
  if (Array.isArray(output)) return output.filter(isObj);
  if (!isObj(output) || depth > 3) return [];
  for (const k of ["results", "posts", "items", "data", "pins", "tweets", "edges"]) {
    const v = output[k];
    if (Array.isArray(v)) return v.filter(isObj);
  }
  for (const v of Object.values(output)) {
    const found = findArray(v, depth + 1);
    if (found.length) return found;
  }
  return [];
}

function toIso(v: unknown): string | undefined {
  if (typeof v === "number") return new Date(v < 1e12 ? v * 1000 : v).toISOString();
  if (typeof v === "string" && !isNaN(Date.parse(v))) return new Date(v).toISOString();
  return undefined;
}

export function normalize(run: Pick<RunRef, "source" | "query" | "platform">, output: unknown): Item[] {
  const rows = findArray(output);
  const items: Item[] = [];
  for (const r of rows) {
    const node = isObj(r.node) ? r.node : r;
    const id = String(pick(node, "id", "post_id", "shortcode", "pin_id", "tweet_id") ?? "");
    if (!id) continue;
    const media = pick(node, "media") as unknown;
    const firstMedia = Array.isArray(media) && isObj(media[0]) ? (media[0] as Obj) : undefined;
    let url = String(pick(node, "url", "permalink", "post_url", "link") ?? "");
    if (run.platform === "reddit" && typeof node.permalink === "string" && node.permalink.startsWith("/"))
      url = `https://www.reddit.com${node.permalink}`;
    if (run.platform === "instagram" && !url && node.shortcode) url = `https://www.instagram.com/p/${node.shortcode}/`;
    const title = pick(node, "title");
    const body = pick(node, "text", "selftext", "caption", "description", "message", "alt_text");
    const text = [title, body].filter((x) => typeof x === "string" && x).join(" — ").slice(0, 600);
    items.push({
      key: `${run.platform}:${id}`,
      platform: run.platform,
      source: run.source,
      query: run.query,
      id,
      url,
      text,
      author: String(
        pick(node, "author_name", "authorName", "author", "owner.username", "pinner.username", "authorUsername") ?? "",
      ),
      mediaType: (firstMedia?.type as string) || (pick(node, "media_type", "type") as string) || undefined,
      image: (pick(node, "image_url", "display_url", "thumbnail_url", "image") as string) || (firstMedia?.url as string) || undefined,
      postedAt: toIso(pick(node, "posted_at", "createdUtc", "created_at", "creation_time", "taken_at", "timestamp")),
      likes: num(pick(node, "like_count", "likeCount", "likes", "reaction_count", "reactionCount", "score", "edge_liked_by", "like")),
      comments: num(pick(node, "comment_count", "commentCount", "replyCount", "numComments", "comments", "edge_media_to_comment")),
      shares: num(pick(node, "share_count", "shareCount", "retweetCount", "shares", "reshare_count")) + num(node.quoteCount),
      saves: num(pick(node, "save_count", "repin_count", "bookmarkCount", "saves")),
      views: num(pick(node, "view_count", "viewCount", "play_count", "video_view_count")),
    });
  }
  return items;
}

export interface PageSuggestion {
  name: string;
  url: string;
  likes: number;
  category: string;
}

/** Finds Facebook pages by name/topic (Monid litescrape, about $0.00015 per search). */
export async function findPages(query: string): Promise<{ pages: PageSuggestion[]; costUsd: number }> {
  const r = await startRun({
    provider: "litescrape",
    endpoint: "/facebook/search-pages",
    input: { queryParams: { query, limit: 10 } },
    maxCost: 0.005,
    tag: "content-finder-find-pages",
    idempotencyKey: `pages-${query}-${Date.now()}`,
  });
  const rows = findArray(r.output);
  const pages = rows
    .map((p) => {
      const alias = (p.page_alias as string) || "";
      const id = String(p.page_id ?? p.id ?? "");
      return {
        name: String(p.name ?? alias),
        url: alias ? `https://www.facebook.com/${alias}` : id ? `https://www.facebook.com/${id}` : "",
        likes: num(p.likes),
        category: String(p.category ?? ""),
      };
    })
    .filter((p) => p.url)
    .sort((a, b) => b.likes - a.likes);
  return { pages, costUsd: r.cost?.value ?? 0 };
}
