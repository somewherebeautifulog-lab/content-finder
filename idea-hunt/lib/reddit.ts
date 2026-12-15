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

/** All searches for one hunt: pain phrases x topic, plus each chosen subreddit. */
export function redditQueries(topic: string, subreddits: string[]): string[] {
  const t = topic.trim();
  const q = PAIN_PHRASES.map((p) => `${p} ${t}`);
  for (const s of subreddits) {
    q.push(`subreddit:${s} ("is there" OR "I wish" OR "would pay" OR frustrated OR alternative OR struggling)`);
  }
  return q;
}

export async function searchReddit(topic: string, subreddits: string[], key: string): Promise<{ posts: RedditPost[]; costUsd: number; failed: number }> {
  const queries = redditQueries(topic, subreddits);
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
      if (!p.id || p.nsfw || !p.title) continue;
      const created = (p.createdUtc ?? 0) * 1000;
      if (created < since) continue; // at most one year old
      const body = (p.selftext ?? "").trim();
      const text = `${p.title}\n${body}`;
      const pain = PAIN_RE.filter((re) => re.test(text)).length;
      const score = p.score ?? 0;
      const comments = p.numComments ?? 0;
      const post: RedditPost = {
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
      if (!byId.has(post.id)) byId.set(post.id, post);
    }
  }
  const posts = [...byId.values()]
    .filter((p) => p.pain > 0 || p.comments >= 5)
    .sort((a, b) => b.rank - a.rank)
    .slice(0, 120);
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
