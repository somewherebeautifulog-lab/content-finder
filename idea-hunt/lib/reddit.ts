import { call, pool } from "./monid";
import type { RedditComment, RedditPost } from "./types";

/**
 * Phrases people use when they have a problem worth building for.
 * Each one becomes a Reddit search together with the topic.
 */
export const PAIN_PHRASES = [
  '"is there an app"',
  '"is there a tool"',
  '"I wish there was"',
  '"I would pay"',
  '"looking for an app"',
  '"alternative to"',
  '"so frustrating"',
  '"how do you keep track"',
  '"spreadsheet"',
  '"hate"',
];

/** Words that show someone has a problem (used to rank posts). */
const PAIN_RE = [
  /is there (an|a) (app|tool|website|software|service)/i,
  /i wish (there was|there were|someone)/i,
  /(would|i'd|i would) (happily )?pay/i,
  /looking for (an|a) (app|tool|way)/i,
  /alternative to/i,
  /frustrat/i,
  /(hate|annoying|pain in the|nightmare|struggl)/i,
  /spreadsheet|manually|by hand/i,
  /how do (you|people) (keep track|manage|handle|organi[sz]e)/i,
  /(doesn'?t|does not|never) (work|exist)/i,
];

/** Words that show a post is a joke or a relatable confession (humor mode ranking). */
const FUNNY_RE = [
  /\b(lol|lmao|haha|😂|🤣)/i,
  /funny|hilarious|joke|meme|humou?r|pun\b|sarcas/i,
  /husband|wife|partner|kids?\b|my (cat|dog)/i,
  /addict|obsess|problem|intervention|enabl/i,
  /stash|hoard|another (skein|ball)|too much yarn|yarn (store|sale)/i,
  /one more row|frog(ged|ging)?\b|rip(ped)? it out|yarn chicken/i,
  /shirt|mug|sticker|sign|quote/i,
  /\bme\b.*\b(when|every time)|be like|nobody:|pov\b/i,
];

const YEAR_MS = 365 * 864e5;

interface RawPost {
  id?: string;
  title?: string;
  selftext?: string;
  subreddit?: string;
  author?: string;
  permalink?: string;
  createdUtc?: number;
  score?: number;
  numComments?: number;
  nsfw?: boolean;
}

/** Searches across all of Reddit: pain phrases x topic (used when no subreddits are given). */
export function redditQueries(topic: string): string[] {
  const t = topic.trim();
  const q = PAIN_PHRASES.map((p) => `${p} ${t}`);
  return q;
}

function toPost(p: RawPost, query: string, since: number, humor = false): RedditPost | null {
  if (!p.id || p.nsfw || !p.title) return null;
  // Ads show up in subreddit listings as posts on a /user/ page with score 0.
  if (p.permalink && !p.permalink.startsWith("/r/")) return null;
  const created = (p.createdUtc ?? 0) * 1000;
  if (created < since) return null; // at most one year old
  const body = (p.selftext ?? "").trim();
  const text = `${p.title}\n${body}`;
  const pain = (humor ? FUNNY_RE : PAIN_RE).filter((re) => re.test(text)).length;
  const score = p.score ?? 0;
  const comments = p.numComments ?? 0;
  return {
    id: p.id,
    title: p.title,
    body: body.slice(0, 4000),
    subreddit: p.subreddit ?? "",
    author: p.author ?? "",
    url: p.permalink ? `https://www.reddit.com${p.permalink}` : `https://www.reddit.com/comments/${p.id}`,
    createdAt: new Date(created).toISOString(),
    score,
    comments,
    pain,
    rank: Math.round((1 + pain) * Math.log2(2 + Math.max(0, score) + 2 * comments) * 10) / 10,
    query,
  };
}

/** Pages of "top of the year" read per chosen subreddit (each page is up to 100 posts). */
const PAGES_PER_SUBREDDIT = 2;
const MAX_POSTS = 120;

/**
 * With subreddits: read each one's top posts of the last 12 months (no global search,
 * so nothing comes from unrelated communities). Without: search all of Reddit
 * for pain phrases together with the topic.
 */
export async function searchReddit(topic: string, subreddits: string[], key: string, humor = false): Promise<{ posts: RedditPost[]; costUsd: number; failed: number }> {
  return subreddits.length ? subredditTop(subreddits, key, humor) : searchAll(topic, key, humor);
}

async function subredditTop(subreddits: string[], key: string, humor: boolean): Promise<{ posts: RedditPost[]; costUsd: number; failed: number }> {
  let costUsd = 0;
  let failed = 0;
  const since = Date.now() - YEAR_MS;
  const wanted = new Set(subreddits.map((s) => s.toLowerCase()));
  const bySub = new Map<string, RedditPost[]>();

  await pool(subreddits, 4, async (sub) => {
    const seen = new Set<string>();
    const list: RedditPost[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < PAGES_PER_SUBREDDIT; page++) {
      const r = await call({
        provider: "anyapi",
        endpoint: "/reddit.subreddit_posts",
        input: { body: { subreddit: sub, sort: "top", timeframe: "year", limit: 100, ...(cursor ? { cursor } : {}), max_cost_usd: 0.0012 } },
        maxCost: 0.002,
        key: `${key}-s${sub}-${page}`,
      });
      costUsd += r.costUsd;
      if (!r.ok) { failed++; break; }
      const data = (r.output as { data?: { posts?: RawPost[]; nextCursor?: string | null } })?.data;
      let added = 0;
      for (const raw of data?.posts ?? []) {
        if (raw.subreddit && !wanted.has(raw.subreddit.toLowerCase())) continue;
        const post = toPost(raw, `r/${sub} top of the year`, since, humor);
        if (!post || seen.has(post.id)) continue;
        seen.add(post.id);
        list.push(post);
        added++;
      }
      cursor = data?.nextCursor ?? undefined;
      if (!cursor || !added) break;
    }
    // Problems (or, in humor mode, jokes) first, then the most discussed.
    list.sort((a, b) => b.rank - a.rank);
    bySub.set(sub, list);
  });

  // Take turns between subreddits so a huge one does not push the small ones out.
  const lists = subreddits.map((s) => bySub.get(s) ?? []);
  const posts: RedditPost[] = [];
  for (let i = 0; posts.length < MAX_POSTS && lists.some((l) => i < l.length); i++) {
    for (const l of lists) if (i < l.length && posts.length < MAX_POSTS) posts.push(l[i]);
  }
  return { posts, costUsd, failed };
}

/** Humor mode searches across all of Reddit. */
const FUNNY_QUERIES = ["funny", "meme", "humor", "joke", "shirt", "addiction", "husband", "stash"];

async function searchAll(topic: string, key: string, humor: boolean): Promise<{ posts: RedditPost[]; costUsd: number; failed: number }> {
  const queries = humor ? FUNNY_QUERIES.map((w) => `${topic.trim()} ${w}`) : redditQueries(topic);
  let costUsd = 0;
  let failed = 0;
  const since = Date.now() - YEAR_MS;
  const byId = new Map<string, RedditPost>();

  const results = await pool(queries, 6, (query, i) =>
    call({
      provider: "anyapi",
      endpoint: "/reddit.search",
      input: { body: { query, sort: "relevance", timeframe: "year", max_cost_usd: 0.0012 } },
      maxCost: 0.002,
      key: `${key}-r${i}`,
    }).then((r) => ({ r, query })),
  );

  for (const { r, query } of results) {
    costUsd += r.costUsd;
    if (!r.ok) { failed++; continue; }
    const raw = ((r.output as { data?: { posts?: RawPost[] } })?.data?.posts ?? []) as RawPost[];
    for (const p of raw) {
      const post = toPost(p, query, since, humor);
      if (post && !byId.has(post.id)) byId.set(post.id, post);
    }
  }
  const posts = [...byId.values()]
    .filter((p) => humor || p.pain > 0 || p.comments >= 5)
    .sort((a, b) => b.rank - a.rank)
    .slice(0, MAX_POSTS);
  return { posts, costUsd, failed };
}

interface RawComment {
  id?: string;
  author?: string;
  body?: string;
  score?: number;
  url?: string;
  parentId?: string;
}

/** Read the comments of the strongest posts (they often hold "me too" and "I'd pay" replies). */
export async function readComments(posts: RedditPost[], howMany: number, key: string): Promise<{ read: number; costUsd: number; failed: number }> {
  const pick = posts.filter((p) => !p.topComments && p.comments >= 3).slice(0, howMany);
  let costUsd = 0;
  let failed = 0;
  let read = 0;
  await pool(pick, 6, async (p) => {
    const r = await call({
      provider: "anyapi",
      endpoint: "/reddit.post_comments",
      input: { body: { url: p.url, max_cost_usd: 0.0012 } },
      maxCost: 0.002,
      key: `${key}-c${p.id}`,
    });
    costUsd += r.costUsd;
    if (!r.ok) { failed++; return; }
    const raw = ((r.output as { data?: { comments?: RawComment[] } })?.data?.comments ?? []) as RawComment[];
    const list: RedditComment[] = raw
      .filter((c) => c.id && c.body && c.body !== "[deleted]" && c.body !== "[removed]" && c.author !== "AutoModerator")
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
      .slice(0, 25)
      .map((c) => ({
        id: c.id!,
        author: c.author ?? "",
        body: c.body!.slice(0, 1200),
        score: c.score ?? 0,
        url: c.url || p.url,
      }));
    p.topComments = list;
    read++;
  });
  return { read, costUsd, failed };
}
