import { getRun, isTerminal, runError, startRun, type MonidRun } from "./monid";
import { AGE_BY_FOUND, NICHES, nicheBySlug, type Platform } from "./niches";
import { PAGE_VERSION, feedPath, getFeed, getNicheState, getSpend, MONTHLY_CAP, readJson, saveSpend, statePath, writeJson, type FbPage, type FeedItem, type NicheFeed, type NicheState } from "./store";

/**
 * The daily collection. A schedule calls tick() every 15 minutes in a morning window; each call
 * works through the day's task list for about 3 minutes and saves where it got to.
 */

type Task =
  | { kind: "fbFind"; niche: string; query: string }
  | { kind: "fbPage"; niche: string; url: string; depth: number; cursor?: string }
  | { kind: "ig"; niche: string; tag: string }
  | { kind: "reddit"; niche: string; sub: string }
  | { kind: "x"; niche: string; query: string }
  | { kind: "pin"; niche: string; query: string };

export interface Job {
  date: string;
  tasks: Task[];
  total: number;
  done: number;
  failed: number;
  startedAt: string;
  finishedAt?: string;
  note?: string;
}

const DAY = 864e5;
const PAGES_PER_NICHE = 10;
const MIN_FIXED = 5;
const FIND_EVERY_DAYS = 14;
const PINS_EVERY_DAYS = 3;
const KEEP_DAYS = 7;
/** Instagram's top posts are reels that keep climbing for weeks, so accept posts up to this old; they are dated by when we found them. */
const IG_MAX_AGE_DAYS = 30;
const KEEP_PER_PLATFORM = 60;
const CONCURRENCY = 8;

const today = () => new Date().toISOString().slice(0, 10);
export const getJob = () => readJson<Job | null>("job.json", null);

// ---------- filters ----------
type Obj = Record<string, unknown>;
const n = (v: unknown) => (typeof v === "number" && isFinite(v) ? v : typeof v === "string" ? parseFloat(v.replace(/[^\d.]/g, "")) || 0 : 0);
const s = (v: unknown) => (typeof v === "string" ? v : "");

const POLITICS = /\b(trump|biden|harris|obama|vance|newsom|democrats?|republicans?|gop|maga|liberals?|leftists?|conservatives?|congress|senate|senator|election|vote|voters|white house|president|governor|politic\w*|government|putin|zelensky|netanyahu|gaza|israel|hamas|immigra\w*|migrants?|refugees?|deport\w*|border|ice raids?|abortion|amurrica|woke|socialis\w*|communis\w*|fascis\w*|nazis?|muslims?|islam\w*)\b/i;
const EN = new Set("the and you your to of a in is it that for my me we our this with be are was have not but when what all they so love life who just one do can will how".split(" "));
function english(text: string): boolean {
  const t = text.slice(0, 400);
  const letters = t.replace(/[^\p{L}]/gu, "");
  if (letters.length < 12) return true; // too short to tell (emoji, one word): keep
  const latin = letters.replace(/[^A-Za-z]/g, "").length / letters.length;
  const words = t.toLowerCase().split(/[^a-z']+/).filter(Boolean);
  const common = words.filter((w) => EN.has(w)).length / Math.max(1, words.length);
  return latin > 0.9 && (words.length < 6 || common > 0.1);
}
const ok = (text: string) => english(text) && !POLITICS.test(text);
const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const a = [...xs].sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};
const norm = (u: string) => u.replace(/^https?:\/\/(www\.|m\.)?facebook\.com\//, "").replace(/[/?#].*$/, (m) => (m.startsWith("?id=") ? m : "")).toLowerCase();
const fbUrl = (u: string) => (/^https?:/.test(u) ? u : `https://www.facebook.com/${u}`);

// ---------- running one task ----------
function spec(t: Task, key: string) {
  const tag = "viral-hunt";
  switch (t.kind) {
    case "fbFind":
      return { provider: "litescrape", endpoint: "/facebook/search-pages", input: { queryParams: { query: t.query, limit: 15, country: "US" } }, maxCost: 0.0002, tag, idempotencyKey: key };
    case "fbPage":
      return { provider: "scrapecreators", endpoint: "/facebook/profile-posts", input: { queryParams: { url: fbUrl(t.url), ...(t.cursor ? { cursor: t.cursor } : {}) } }, maxCost: 0.003, tag, idempotencyKey: key };
    case "ig":
      return { provider: "anyapi", endpoint: "/instagram.hashtag_top_posts", input: { body: { hashtag: t.tag, max_cost_usd: 0.002 } }, maxCost: 0.0021, tag, idempotencyKey: key };
    case "reddit":
      return { provider: "anyapi", endpoint: "/reddit.subreddit_posts", input: { body: { subreddit: t.sub, sort: "top", timeframe: "day", limit: 25, max_cost_usd: 0.0012 } }, maxCost: 0.0013, tag, idempotencyKey: key };
    case "x": {
      const since = new Date(Date.now() - DAY).toISOString().slice(0, 10);
      return { provider: "anyapi", endpoint: "/twitter.search", input: { body: { query: `${t.query} since:${since}`, queryType: "Top", max_cost_usd: 0.0008 } }, maxCost: 0.0009, tag, idempotencyKey: key };
    }
    case "pin":
      return { provider: "everyinfra", endpoint: "/pinterest/search", input: { body: { keyword: t.query, limit: 8 } }, maxCost: 0.012, tag, idempotencyKey: key };
  }
}

async function exec(t: Task, key: string): Promise<MonidRun> {
  let r = await startRun(spec(t, key));
  const t0 = Date.now();
  while (r.runId && !isTerminal(r) && Date.now() - t0 < 90_000) {
    await new Promise((res) => setTimeout(res, 3000));
    r = await getRun(r.runId);
  }
  return r;
}

// ---------- reading results ----------
const out = (r: MonidRun) => (r.output ?? {}) as Obj;
const data = (r: MonidRun) => ((out(r).data ?? {}) as Obj);
const isoSec = (v: unknown) => (n(v) ? new Date(n(v) * 1000).toISOString() : undefined);
const fresh = (iso: string | undefined, days: number) => !iso || Date.now() - Date.parse(iso) < days * DAY;

function fbPosts(r: MonidRun, page: string): (FeedItem & { inter: number })[] {
  const rows = (Array.isArray(out(r).posts) ? out(r).posts : []) as Obj[];
  const now = new Date().toISOString();
  return rows.flatMap((p) => {
    const id = s(p.id);
    if (!id || !n(p.publishTime)) return [];
    const author = (p.author ?? {}) as Obj;
    const likes = n(p.reactionCount), comments = n(p.commentCount), shares = n(p.share_count);
    const inter = likes + comments + shares;
    return [{
      id: `fb-${id}`, platform: "facebook" as const, url: s(p.permalink) || s(p.url), text: s(p.text).slice(0, 600), image: s(p.image) || undefined,
      video: !!(p.videoDetails && Object.keys(p.videoDetails as Obj).length) || s(p.url).includes("/reel/"),
      author: s(author.name), authorUrl: page, postedAt: isoSec(p.publishTime), likes, comments, shares, views: n(p.videoViewCount) || undefined,
      score: inter, via: s(author.name) || "Page", foundAt: now, inter,
    }];
  });
}

function igPosts(r: MonidRun, tag: string): FeedItem[] {
  const rows = (Array.isArray(data(r).posts) ? data(r).posts : []) as Obj[];
  const now = new Date().toISOString();
  return rows.flatMap((p) => {
    const id = s(p.id) || s(p.shortcode);
    const postedAt = isoSec(p.createdUtc);
    if (!id || !fresh(postedAt, IG_MAX_AGE_DAYS)) return [];
    const media = (Array.isArray(p.media) ? p.media : []) as Obj[];
    const likes = n(p.likes), comments = n(p.comments);
    return [{
      id: `ig-${id}`, platform: "instagram" as const, url: s(p.url) || `https://www.instagram.com/p/${s(p.shortcode)}/`, text: s(p.caption).slice(0, 600),
      image: s(media[0]?.url) || undefined, video: !!n(p.durationSeconds) || s(p.productType) === "clips",
      author: s(p.username), authorUrl: s(p.username) ? `https://www.instagram.com/${s(p.username)}/` : undefined, postedAt,
      likes, comments, shares: n(p.reshares), views: n(p.views) || undefined, score: likes + comments * 2, via: `#${tag}`, foundAt: now,
    }];
  });
}

function redditPosts(r: MonidRun, sub: string): FeedItem[] {
  const rows = (Array.isArray(data(r).posts) ? data(r).posts : []) as Obj[];
  const now = new Date().toISOString();
  return rows.flatMap((p) => {
    const id = s(p.id);
    if (!id || p.nsfw) return [];
    const url = s(p.url);
    const media = (Array.isArray(p.media) ? p.media : []) as Obj[];
    const image = s(media[0]?.url) || (/\.(jpe?g|png|gif|webp)(\?|$)/i.test(url) || /i\.redd\.it/.test(url) ? url : undefined);
    const likes = n(p.score), comments = n(p.numComments);
    return [{
      id: `rd-${id}`, platform: "reddit" as const, url: s(p.permalink) ? `https://www.reddit.com${s(p.permalink)}` : url,
      text: [s(p.title), s(p.selftext)].filter(Boolean).join("\n\n").slice(0, 600), image, video: /v\.redd\.it/.test(url) || media.some((m) => s(m.type) === "video"),
      author: `u/${s(p.author)}`, authorUrl: undefined, postedAt: isoSec(p.createdUtc), likes, comments, shares: 0,
      score: likes + comments * 2, via: `r/${sub}`, foundAt: now,
    }];
  });
}

function xPosts(r: MonidRun): FeedItem[] {
  const rows = (Array.isArray(data(r).items) ? data(r).items : []) as Obj[];
  const now = new Date().toISOString();
  return rows.flatMap((p) => {
    const id = s(p.id);
    const postedAt = isoSec(p.createdUtc);
    if (!id || p.isReply || !fresh(postedAt, 2)) return [];
    const media = (Array.isArray(p.media) ? p.media : []) as Obj[];
    const likes = n(p.likeCount), comments = n(p.replyCount), shares = n(p.retweetCount) + n(p.quoteCount);
    return [{
      id: `x-${id}`, platform: "x" as const, url: s(p.url) || `https://x.com/i/status/${id}`, text: s(p.text).replace(/\s*https:\/\/t\.co\/\S+/g, "").trim().slice(0, 600),
      image: s(media[0]?.url) || undefined, video: media.some((m) => s(m.type) !== "photo"),
      author: s(p.authorName) || `@${s(p.authorUsername)}`, authorUrl: s(p.authorUsername) ? `https://x.com/${s(p.authorUsername)}` : undefined,
      postedAt, likes, comments, shares, views: n(p.viewCount) || undefined, score: likes + comments * 2 + shares * 3, via: "X search", foundAt: now,
    }];
  });
}

function pinPosts(r: MonidRun, query: string): FeedItem[] {
  const o = r.output as { results?: unknown[] } | unknown[] | undefined;
  const rows = ((Array.isArray(o) ? o : o?.results) ?? []) as Obj[];
  const now = new Date().toISOString();
  return rows.flatMap((p) => {
    const id = s(p.id) || s(p.url);
    if (!id) return [];
    const saves = n(p.save_count) || n(p.repin_count);
    const likes = n(p.reaction_count);
    return [{
      id: `pin-${id}`, platform: "pinterest" as const, url: s(p.url), text: [s(p.title), s(p.text) || s(p.alt_text)].filter(Boolean).join("\n").slice(0, 600),
      image: s(p.image_url) || undefined, video: /video/i.test(s(p.media_type)), author: s(p.author_name) || s(p.author_username),
      authorUrl: s(p.author_url) || undefined, postedAt: s(p.posted_at) || undefined, likes, comments: n(p.comment_count), shares: saves,
      score: saves + likes, via: `“${query}”`, foundAt: now,
    }];
  });
}

/** Page types that post content to a wide audience; shops, brands, bands, churches and politicians are skipped. */
const SKIP_CATEGORY = /shop|store|brand|product|musician|band|cinema|theater|video game|games\/toys|app page|software|restaurant|cafe|school|college|university|church|relig|politic|government|party|clothing|company|business|retail|local|service|agency|hotel|real estate|bank|hospital|clinic|gift|boutique|salon|event|festival/i;
const MIN_PAGE_LIKES = 100_000;

function fbFoundPages(r: MonidRun): { url: string; name: string; likes: number }[] {
  const rows = (Array.isArray(out(r).pages) ? out(r).pages : []) as Obj[];
  return rows.flatMap((p) => {
    const alias = s(p.page_alias), id = s(p.page_id), likes = n(p.likes);
    if ((!alias && !id) || likes < MIN_PAGE_LIKES || SKIP_CATEGORY.test(s(p.category)) || !english(s(p.name))) return [];
    return [{ url: alias ? `https://www.facebook.com/${alias}` : `https://www.facebook.com/profile.php?id=${id}`, name: s(p.name), likes }];
  });
}

// ---------- the job ----------
async function buildJob(): Promise<Job> {
  const tasks: Task[] = [];
  const states = await Promise.all(NICHES.map((x) => getNicheState(x.slug)));
  const now = Date.now();
  NICHES.forEach((niche, i) => {
    const st = states[i];
    // With enough hand-picked Pages, the niche follows only those.
    const handPicked = (niche.fbPages?.length ?? 0) >= MIN_FIXED;
    const needFind = !handPicked && (st.pages.length < PAGES_PER_NICHE - 2 || !st.lastFind || now - Date.parse(st.lastFind) > FIND_EVERY_DAYS * DAY);
    if (needFind) for (const q of niche.fbFind) tasks.push({ kind: "fbFind", niche: niche.slug, query: q });
    // Fixed Pages first, then the ones found by search.
    const fixed = (niche.fbPages ?? []).map(fbUrl);
    const urls = handPicked ? fixed : [...fixed, ...st.pages.map((p) => p.url).filter((u) => !fixed.some((f) => norm(f) === norm(u)))];
    for (const url of urls) tasks.push({ kind: "fbPage", niche: niche.slug, url, depth: 0 });
    for (const tag of niche.igTags) tasks.push({ kind: "ig", niche: niche.slug, tag });
    for (const sub of niche.subreddits) tasks.push({ kind: "reddit", niche: niche.slug, sub });
    tasks.push({ kind: "x", niche: niche.slug, query: niche.x });
    if (!st.lastPins || now - Date.parse(st.lastPins) > PINS_EVERY_DAYS * DAY - 6 * 36e5)
      for (const q of niche.pins) tasks.push({ kind: "pin", niche: niche.slug, query: q });
  });
  // Finding Pages first, so new Pages are read the same day.
  tasks.sort((a, b) => (a.kind === "fbFind" ? 0 : 1) - (b.kind === "fbFind" ? 0 : 1));
  return { date: today(), tasks, total: tasks.length, done: 0, failed: 0, startedAt: new Date().toISOString() };
}

const taskKey = (t: Task) => `${t.kind}:${t.niche}:${"url" in t ? `${norm(t.url)}:${t.depth}` : "tag" in t ? t.tag : "sub" in t ? t.sub : t.query}`;

function mergeFeed(feed: NicheFeed, items: FeedItem[], pages: Set<string>): NicheFeed {
  // Facebook posts stay only while their Page is still followed.
  const map = new Map(feed.items.filter((i) => i.platform !== "facebook" || pages.has(norm(i.authorUrl ?? ""))).map((i) => [i.id, i]));
  for (const it of items) {
    const old = map.get(it.id);
    map.set(it.id, old ? { ...old, ...it, foundAt: old.foundAt } : it);
  }
  const keep = [...map.values()].filter((i) => fresh(AGE_BY_FOUND.has(i.platform) ? i.foundAt : i.postedAt ?? i.foundAt, KEEP_DAYS) && fresh(i.foundAt, KEEP_DAYS + 1));
  const byPlatform = new Map<Platform, FeedItem[]>();
  for (const i of keep) byPlatform.set(i.platform, [...(byPlatform.get(i.platform) ?? []), i]);
  const rank = (i: FeedItem) => (i.platform === "facebook" ? (i.times ?? 0) * 1e6 + i.score : i.score);
  const items2 = [...byPlatform.values()].flatMap((xs) => xs.sort((a, b) => rank(b) - rank(a)).slice(0, KEEP_PER_PLATFORM));
  return { updatedAt: new Date().toISOString(), items: items2 };
}

/** Works through today's tasks for about budgetMs. */
export async function tick(budgetMs = 180_000, restart = false): Promise<{ message: string; job?: Job }> {
  const t0 = Date.now();
  if (!process.env.MONID_API_KEY) return { message: "MONID_API_KEY is not set" };
  let job = await getJob();
  if (!job || job.date !== today() || (restart && !job.tasks.length)) job = await buildJob();
  if (!job.tasks.length) return { message: `Done for ${job.date}`, job };
  const spend = await getSpend();

  const feeds = new Map<string, NicheFeed>();
  const states = new Map<string, NicheState>();
  const feedOf = async (slug: string) => feeds.get(slug) ?? (feeds.set(slug, await getFeed(slug)), feeds.get(slug)!);
  const stateOf = async (slug: string) => states.get(slug) ?? (states.set(slug, await getNicheState(slug)), states.get(slug)!);
  const newItems = new Map<string, FeedItem[]>();
  const add = (slug: string, xs: FeedItem[]) => newItems.set(slug, [...(newItems.get(slug) ?? []), ...xs.filter((x) => ok(x.text))]);

  while (job.tasks.length && Date.now() - t0 < budgetMs) {
    if (spend.usd >= MONTHLY_CAP) {
      job.note = `Stopped: this month's spending cap of $${MONTHLY_CAP} is reached.`;
      break;
    }
    const batch = job.tasks.splice(0, CONCURRENCY);
    const results = await Promise.all(
      batch.map(async (t) => {
        try {
          return { t, r: await exec(t, `${job!.date}:${taskKey(t)}`.slice(0, 250)) };
        } catch (e) {
          return { t, err: e instanceof Error ? e.message : String(e) };
        }
      }),
    );
    for (const { t, r, err } of results) {
      if (r) {
        spend.usd = Math.round((spend.usd + (r.cost?.value ?? 0)) * 1e6) / 1e6;
        spend.runs++;
      }
      const e = err ?? (r ? runError(r) : "no answer");
      if (e || !r) {
        job.failed++;
        continue;
      }
      job.done++;
      const st = await stateOf(t.niche);
      if (t.kind === "fbFind") {
        st.lastFind = new Date().toISOString();
        const have = new Set(st.pages.map((p) => norm(p.url)));
        for (const a of fbFoundPages(r).sort((x, y) => y.likes - x.likes)) {
          if (st.pages.length >= PAGES_PER_NICHE || have.has(norm(a.url)) || st.dropped?.includes(norm(a.url))) continue;
          have.add(norm(a.url));
          st.pages.push({ url: a.url, name: a.name, seen: [], addedAt: new Date().toISOString(), v: PAGE_VERSION, checked: 0, hits: 0 });
          job.tasks.push({ kind: "fbPage", niche: t.niche, url: a.url, depth: 0 });
          job.total++;
        }
      } else if (t.kind === "fbPage") {
        const posts = fbPosts(r, t.url);
        let page = st.pages.find((p) => norm(p.url) === norm(t.url));
        const isFixed = (nicheBySlug(t.niche)?.fbPages ?? []).some((f) => norm(fbUrl(f)) === norm(t.url));
        if (!page && isFixed) {
          page = { url: t.url, name: "", seen: [], addedAt: new Date().toISOString(), v: PAGE_VERSION, fixed: true };
          st.pages.push(page);
        }
        if (page) {
          // A Page that mostly posts about something else is dropped (checked on its first posts).
          const topic = nicheBySlug(t.niche)?.topic;
          const known = new Set(page.seen.map((x) => x.id));
          for (const p of posts) if (topic && !known.has(p.id)) {
            page.checked = (page.checked ?? 0) + 1;
            if (topic.test(p.text)) page.hits = (page.hits ?? 0) + 1;
          }
          const checked = page.checked ?? 0, hits = page.hits ?? 0;
          if (!page.fixed && ((checked >= 3 && hits === 0) || (checked >= 6 && hits / checked < 0.34))) {
            st.pages = st.pages.filter((x) => x !== page);
            st.dropped = [...(st.dropped ?? []), norm(page.url)].slice(-200);
            continue;
          }
          const seen = new Map(page.seen.map((x) => [x.id, x.inter]));
          for (const p of posts) seen.set(p.id, p.inter);
          page.seen = [...seen].map(([id, inter]) => ({ id, inter })).slice(-30);
          if (!page.name && posts[0]?.author) page.name = posts[0].author;
        }
        const usual = page && page.seen.length >= 5 ? median(page.seen.map((x) => x.inter)) : 0;
        add(t.niche, posts.filter((p) => fresh(p.postedAt, 2)).map(({ inter, ...p }) => ({ ...p, times: usual > 0 ? Math.round((inter / usual) * 10) / 10 : undefined })));
        // Busy Pages: read one more page of posts if all three were from the last day.
        const cursor = s(out(r).cursor);
        if (t.depth < 1 && cursor && posts.length && posts.every((p) => fresh(p.postedAt, 1))) {
          job.tasks.unshift({ ...t, depth: t.depth + 1, cursor });
          job.total++;
        }
      } else if (t.kind === "ig") add(t.niche, igPosts(r, t.tag));
      else if (t.kind === "reddit") add(t.niche, redditPosts(r, t.sub));
      else if (t.kind === "x") add(t.niche, xPosts(r));
      else if (t.kind === "pin") {
        st.lastPins = new Date().toISOString();
        add(t.niche, pinPosts(r, t.query));
      }
    }
  }

  // Save what changed.
  for (const [slug, items] of newItems) {
    const fixed = nicheBySlug(slug)?.fbPages ?? [];
    const pages = new Set(fixed.length >= MIN_FIXED ? fixed.map((f) => norm(fbUrl(f))) : (await stateOf(slug)).pages.map((p) => norm(p.url)));
    feeds.set(slug, mergeFeed(await feedOf(slug), items.filter((i) => i.platform !== "facebook" || pages.has(norm(i.authorUrl ?? ""))), pages));
  }
  if (!job.tasks.length) job.finishedAt = new Date().toISOString();
  await Promise.all([
    ...[...feeds].map(([slug, f]) => writeJson(feedPath(slug), f)),
    ...[...states].map(([slug, st]) => writeJson(statePath(slug), st)),
    writeJson("job.json", job),
    saveSpend(spend),
  ]);
  return { message: `${job.done} of ${job.total} done, ${job.failed} failed, ${job.tasks.length} left. This month: $${spend.usd.toFixed(2)}.`, job };
}

export type { FbPage };
