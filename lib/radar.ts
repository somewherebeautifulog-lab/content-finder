import { addSpend, getConfig, getSpend, getState, readJson, writeJson } from "./store";
import { getRun, isTerminal, runError, startRun, type MonidRun } from "./monid";
import { fbUrl } from "./sources";
import { MY_NICHE, NICHE_PAGES } from "./niches";
import { NICHE_SEED, NICHE_SEED_2 } from "./nicheSeed";
import { createDecipheriv } from "crypto";
import { gunzipSync } from "zlib";
import { DEFAULT_PIN_TEXT, parseText } from "./pinKeywords";
import type { OwnPostStat, PageConfig } from "./types";

/**
 * The viral radar: a watch list of Facebook pages that post content like yours. Each page's
 * "usual" is the median interactions (reactions + comments + shares) of its recent posts;
 * every new post is graded by how many times its own page's usual it got.
 * Pages are found from your own best posts: the authors behind posts like yours that did well.
 */

export interface WatchPage {
  url: string;
  name?: string;
  addedBy: "you" | "auto";
  /** Median interactions of the page's recent posts. */
  usual?: number;
  /** Recent posts seen (newest first), used for the usual. */
  seen: { id: string; inter: number; at: string }[];
  lastScan?: string;
  error?: string;
  /** Niche tab the page belongs to; none = "My page" (pages like yours). */
  niche?: string;
  /** Last scan: posts from the last 7 days we hold, how far back they go, and whether the read limit cut it short. */
  cover?: { posts: number; back?: string; cut: boolean };
}

export interface RadarPost {
  id: string;
  url: string;
  text: string;
  image?: string;
  video: boolean;
  pageUrl: string;
  pageName: string;
  postedAt: string;
  reactions: number;
  comments: number;
  shares: number;
  views: number;
  inter: number;
  /** Times the page's usual. */
  times: number;
  /** Older viral posts: the niche the post was saved under. */
  niche?: string;
}

interface RadarRun {
  pageUrl: string;
  runId?: string;
  depth: number;
  done: boolean;
  error?: string;
  /** Search runs ("find" jobs): the query and its topic. */
  query?: string;
  group?: string;
}

interface RadarJob {
  kind: "scan" | "find";
  id: string;
  startedAt: string;
  runs: RadarRun[];
  costUsd: number;
  busyUntil?: number;
  /** "find" then a scan of what was found. */
  thenScan?: boolean;
  /** "find": pages added so far. */
  found?: number;
  /** "scan": the niche read (My page = your pages, read every day). */
  niche?: string;
}

export interface Suggestion {
  url: string;
  name: string;
  inter: number;
  text: string;
  /** Different searches (of your topics) this page showed up in: more = more like you. */
  hits?: number;
  topics?: string[];
}

export interface Radar {
  watch: WatchPage[];
  /** Pages "Find pages like mine" found; they join the radar only when you add them. */
  suggested?: Suggestion[];
  posts: RadarPost[];
  job?: RadarJob;
  lastScanAt?: string;
  lastFindAt?: string;
  message?: string;
  /**
   * Posts you copied, downloaded or marked: post id -> when. Kept apart from `posts`
   * because every scan rewrites the posts.
   */
  used?: Record<string, string>;
  /** Each "Find more pages" click searches the next topics, so a click finds new pages. */
  findRound?: number;
  /** Pages you said no to or removed: never suggested again. */
  skip?: string[];
  /** Posts of your added pages already searched for look-alike pages. */
  seedDone?: string[];
  /** Niches whose pages are not read (old switch, no longer used). */
  nicheOff?: string[];
  /** When each niche was last read (niche pages are read only when you ask). */
  nicheReadAt?: Record<string, string>;
  /** The niche pages were put on the radar once (pages you remove stay removed). */
  nicheSeeded?: boolean;
  /** Their posts from the Content Radar exports were loaded once (first batch). */
  postsSeeded?: boolean;
  /** Niches whose pages were put on the radar, and post batches loaded (each happens once). */
  seededNiches?: string[];
  seededBatches?: string[];
  /** Old place of the saved best posts (moved to their own file, radar-old.json). */
  best?: RadarPost[];
  /** Older viral posts kept per niche (the posts are in radar-old.json). */
  oldCounts?: Record<string, number>;
  /** What the current posts looked like when last added to the older viral posts (skips needless work). */
  oldSig?: string;
  /** The older viral posts were rebuilt from the export files once (1,000 a niche). */
  oldV2?: boolean;
}

const EMPTY: Radar = { watch: [], posts: [] };
export const getRadar = (pageId: string) => readJson<Radar>(`pages/${pageId}/radar.json`, { ...EMPTY, watch: [], posts: [] });
/** Saves the radar. Marks are only changed by markRadarPost: every other save keeps the stored ones,
 * so a scan running in the background can't wipe a mark made meanwhile. */
async function saveRadar(pageId: string, r: Radar, ownUsed = false, extraOld: RadarPost[] = []) {
  const stored = await getRadar(pageId);
  if (!ownUsed) r.used = stored.used;
  // Older viral posts: only when the posts changed (or old saved best is still in the radar file).
  const legacy = r.best ?? stored.best;
  const sig = `${r.posts.length}:${r.posts.reduce((s, p) => s + p.inter + p.times, 0)}`;
  // While a read runs, posts are graded for the moment: they are added when it ends.
  if (legacy || extraOld.length || (!r.job && (sig !== stored.oldSig || !stored.oldCounts))) {
    const old = await getOld(pageId);
    const merged = mergeOld([...(legacy ?? []), ...old], [...extraOld, ...r.posts], r.watch);
    await writeJson(oldPath(pageId), merged);
    r.oldCounts = {};
    for (const p of merged) r.oldCounts[p.niche ?? MY_NICHE] = (r.oldCounts[p.niche ?? MY_NICHE] ?? 0) + 1;
    r.oldSig = sig;
  } else {
    r.oldCounts = stored.oldCounts ?? r.oldCounts;
    r.oldSig = stored.oldSig ?? r.oldSig;
  }
  delete r.best;
  await writeJson(`pages/${pageId}/radar.json`, r);
}

const OLD_KEEP = 1000; // older viral posts kept per niche
const OLD_MIN = 2; // only posts at 2× their page's usual or more
const oldPath = (pageId: string) => `pages/${pageId}/radar-old.json`;
const getOld = (pageId: string) => readJson<RadarPost[]>(oldPath(pageId), []);

/**
 * Older viral posts: a post at 2× or more stays until a better one pushes it out of its niche's 1,000
 * (best = most times its page's usual). A post already there gets its newest numbers; nothing else changes.
 */
function mergeOld(old: RadarPost[], posts: RadarPost[], watch: WatchPage[]): RadarPost[] {
  const nicheOf = new Map(watch.map((w) => [norm(w.url), w.niche ?? MY_NICHE]));
  const byId = new Map<string, RadarPost>();
  for (const p of old) if (!byId.has(p.id)) byId.set(p.id, { ...p, niche: p.niche ?? nicheOf.get(norm(p.pageUrl)) ?? MY_NICHE });
  for (const p of posts) {
    const had = byId.get(p.id);
    if (had) byId.set(p.id, { ...p, niche: had.niche, times: p.times > 0 ? p.times : had.times });
    else if (p.times >= OLD_MIN) byId.set(p.id, { ...p, niche: p.niche ?? nicheOf.get(norm(p.pageUrl)) ?? MY_NICHE });
  }
  const count = new Map<string, number>();
  return [...byId.values()]
    .sort((a, b) => b.times - a.times)
    .filter((p) => {
      const k = p.niche ?? MY_NICHE;
      const c = (count.get(k) ?? 0) + 1;
      count.set(k, c);
      return c <= OLD_KEEP;
    });
}

/** Older viral posts of one niche ("all": the best 1,000 of every niche together). */
export async function getOldPosts(pageId: string, niche: string): Promise<RadarPost[]> {
  const old = await getOld(pageId);
  if (niche === "*") return old; // every niche, for looking a post up
  return niche === "all" ? old.slice(0, OLD_KEEP) : old.filter((p) => (p.niche ?? MY_NICHE) === niche);
}

const POSTS_CALL_USD = 0.00188; // ScrapeCreators page posts: ~3 posts a call, with shares
const SEARCH_CALL_USD = 0.016; // AnyAPI post search: up to 20 posts a call
const MAX_WATCH = 200;
const BASELINE = 30; // posts used for a page's usual
const KEEP_DAYS = 7;
const FRESH_DAYS = 7; // keep paging until posts are older than this (the whole window the radar shows)
const REFRESH_DAYS = 2; // re-read known posts this young, so their numbers stay current
const MAX_READS = 80; // per page per scan: about 240 posts, enough for 7 days of a page posting 30+ a day
const SEEN_KEEP = 150; // posts remembered per page
const MIN_AUTHOR_INTER = 1000; // a search hit this big makes its page worth suggesting
const FIND_LOCATION = "United States";

const day = 864e5;
const short = (u: string) => u.replace(/^https?:\/\/(www\.)?facebook\.com\//i, "");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const median = (xs: number[]) => {
  const s = xs.filter((x) => x >= 0).sort((a, b) => a - b);
  if (!s.length) return 0;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const norm = (u: string) => fbUrl(u).replace(/\/+$/, "").replace(/^http:/, "https:").replace("://facebook.com", "://www.facebook.com").toLowerCase();

export function grade(times: number): "A+" | "A" | "B" | "C" | "" {
  return times >= 10 ? "A+" : times >= 4 ? "A" : times >= 2 ? "B" : times >= 0.8 ? "C" : "";
}

/** Your own posts graded the same way: interactions against your page's usual. */
export function ownGrades(posts: OwnPostStat[]) {
  const inter = (p: OwnPostStat) => p.likes + p.comments + p.shares;
  const usual = median(posts.map(inter)) || 1;
  const graded = posts
    .map((p) => ({ ...p, inter: inter(p), times: Math.round((inter(p) / usual) * 10) / 10 }))
    .sort((a, b) => b.times - a.times);
  const byType = new Map<string, number[]>();
  for (const p of graded) {
    const t = p.mediaType === "video" ? "Video / reel" : p.image ? "Photo" : p.url.includes("/reel/") ? "Video / reel" : "Text / link";
    byType.set(t, [...(byType.get(t) ?? []), p.times]);
  }
  const types = [...byType].map(([type, xs]) => ({ type, posts: xs.length, typical: Math.round(median(xs) * 10) / 10, hits: xs.filter((x) => x >= 2).length }));
  return { usual: Math.round(usual), graded, types: types.sort((a, b) => b.typical - a.typical) };
}

// ---------- reading Monid output ----------

type Obj = Record<string, unknown>;
const n = (v: unknown) => (typeof v === "number" && isFinite(v) ? v : typeof v === "string" ? parseFloat(v) || 0 : 0);

function pagePosts(out: unknown, pageUrl: string): { posts: RadarPost[]; cursor?: string } {
  const o = (out ?? {}) as Obj;
  const rows = (Array.isArray(o.posts) ? o.posts : []) as Obj[];
  const posts: RadarPost[] = [];
  for (const r of rows) {
    const id = String(r.id ?? "");
    const ts = n(r.publishTime);
    if (!id || !ts) continue;
    const author = (r.author ?? {}) as Obj;
    const video = !!(r.videoDetails && Object.keys(r.videoDetails as Obj).length) || String(r.url ?? "").includes("/reel/");
    const reactions = n(r.reactionCount);
    const comments = n(r.commentCount);
    const shares = n(r.share_count);
    posts.push({
      id,
      url: String(r.permalink ?? r.url ?? ""),
      text: String(r.text ?? "").slice(0, 4000),
      image: (r.image as string) || undefined,
      video,
      pageUrl,
      pageName: String(author.name ?? ""),
      postedAt: new Date(ts * 1000).toISOString(),
      reactions,
      comments,
      shares,
      views: n(r.videoViewCount),
      inter: reactions + comments + shares,
      times: 0,
    });
  }
  return { posts, cursor: (o.cursor as string) || undefined };
}

const EN = new Set("the and you your to of a in is it that for my me we our this with be are was have not but when what all they so love god life who just one do can will".split(" "));
/** True when a post reads as English (most search junk is in other languages or scripts). */
function english(text: string): boolean {
  const t = text.slice(0, 400);
  const letters = t.replace(/[^\p{L}]/gu, "");
  if (letters.length < 15) return false;
  const latin = letters.replace(/[^A-Za-z]/g, "").length / letters.length;
  const words = t.toLowerCase().split(/[^a-z']+/).filter(Boolean);
  const common = words.filter((w) => EN.has(w)).length / Math.max(1, words.length);
  return latin > 0.9 && common > 0.15;
}

function searchAuthors(out: unknown): Suggestion[] {
  const items = (((out ?? {}) as Obj).data as Obj | undefined)?.items;
  if (!Array.isArray(items)) return [];
  return (items as Obj[])
    .map((i) => ({
      url: String(i.authorUrl ?? ""),
      name: String(i.authorName ?? ""),
      inter: n(i.reactionCount) + n(i.commentCount) + n(i.shareCount),
      text: String(i.text ?? "").slice(0, 200),
    }))
    .filter((a) => /facebook\.com\//.test(a.url) && !/\/groups\//.test(a.url) && english(a.text));
}

// ---------- starting runs ----------

function postsRun(pageId: string, jobId: string, pageUrl: string, depth: number, cursor?: string) {
  return startRun({
    provider: "scrapecreators",
    endpoint: "/facebook/profile-posts",
    input: { queryParams: { url: fbUrl(pageUrl), ...(cursor ? { cursor } : {}) } },
    maxCost: 0.003,
    tag: `content-finder-${pageId}`,
    idempotencyKey: `${jobId}-${norm(pageUrl)}-${depth}`.slice(0, 250),
  });
}

async function start(run: RadarRun, launch: () => Promise<MonidRun>) {
  try {
    const r = await launch();
    run.runId = r.runId;
    if (!r.runId) {
      run.done = true;
      run.error = r.message || r.errorCode || "not started";
    }
  } catch (e) {
    run.done = true;
    run.error = e instanceof Error ? e.message : String(e);
  }
}

async function budgetLeft() {
  const [cfg, spend] = await Promise.all([getConfig(), getSpend()]);
  return cfg.monthlyCapUsd - spend.totalUsd;
}

async function loadPage(pageId: string): Promise<PageConfig | undefined> {
  return (await getConfig()).pages.find((p) => p.id === pageId);
}

/** Pages the job reads (pages of niches turned off are left out). */
const inJob = (watch: WatchPage[], job: RadarJob) => watch.filter((w) => job.runs.some((x) => norm(x.pageUrl) === norm(w.url)));

const running = (r: Radar) => !!r.job && Date.now() - Date.parse(r.job.startedAt) < 3 * 3600e3;

// ---------- public actions ----------

/** Adds one or many pages (links or page names, separated by spaces, commas or new lines). */
export async function addWatch(pageId: string, urls: string, niche?: string) {
  const r = await getRadar(pageId);
  const list = urls.split(/[\s,]+/).map((x) => x.trim()).filter((x) => x && /[a-z0-9]/i.test(x));
  for (const x of list) {
    const u = fbUrl(x);
    if (r.watch.length >= MAX_WATCH || r.watch.some((w) => norm(w.url) === norm(u))) continue;
    const sug = r.suggested?.find((g) => norm(g.url) === norm(u));
    r.watch.push({ url: u, name: sug?.name, addedBy: "you", seen: [], ...(niche && niche !== MY_NICHE ? { niche } : {}) });
  }
  r.suggested = (r.suggested ?? []).filter((g) => !r.watch.some((w) => norm(w.url) === norm(g.url)));
  await saveRadar(pageId, r);
  return r;
}

/** Puts each niche's pages on the radar once, each in its niche, and loads their posts from the exports once.
 * Pages you remove stay removed; pages already on the radar keep their place. */
export async function seedNiches(pageId: string): Promise<Radar> {
  const r = await getRadar(pageId);
  // Older radars: the first 5 niches and their posts were done with single flags.
  const firstFive = ["Animals", "Cats", "Health & Wellness", "Nostalgia", "Parenting"];
  const niches = new Set(r.seededNiches ?? (r.nicheSeeded ? firstFive : []));
  const batches = new Set(r.seededBatches ?? (r.postsSeeded ? ["dec18a"] : []));
  const todo = Object.keys(NICHE_PAGES).filter((n) => !niches.has(n));
  const key = process.env.NICHE_SEED_KEY;
  const todoBatches = key ? SEED_BATCHES.filter((b) => !batches.has(b.id)) : [];
  if (!todo.length && !todoBatches.length && (r.oldV2 || !key)) return r;
  for (const niche of todo) {
    for (const [id, name] of NICHE_PAGES[niche]) {
      const u = fbUrl(id);
      if (r.watch.length >= MAX_WATCH || r.watch.some((w) => norm(w.url) === norm(u))) continue;
      r.watch.push({ url: u, name, addedBy: "you", niche, seen: [] });
    }
    niches.add(niche);
  }
  for (const b of todoBatches) if (seedPosts(r, b.data, key!)) batches.add(b.id);
  // Once: every viral post of the files goes into the older viral posts (they held only 200 a niche before).
  const extra: RadarPost[] = [];
  if (!r.oldV2 && key) {
    for (const b of SEED_BATCHES) seedPosts(r, b.data, key, extra);
    r.oldV2 = true;
  }
  r.seededNiches = [...niches];
  r.seededBatches = [...batches];
  r.nicheSeeded = true;
  await saveRadar(pageId, r, false, extra);
  return r;
}

const SEED_BATCHES = [
  { id: "dec18a", data: NICHE_SEED },
  { id: "dec18b", data: NICHE_SEED_2 },
];

/** Loads one encrypted batch of the niche pages' posts (only pages on the radar). */
function seedPosts(r: Radar, seed: string, key: string, into?: RadarPost[]): boolean {
  try {
    const raw = Buffer.from(seed, "base64");
    const d = createDecipheriv("aes-256-gcm", Buffer.from(key, "base64"), raw.subarray(0, 12));
    d.setAuthTag(raw.subarray(12, 28));
    const data = JSON.parse(gunzipSync(Buffer.concat([d.update(raw.subarray(28)), d.final()])).toString("utf8")) as Record<
      string,
      { usual: number; posts: Omit<FileRow, "pageUrl" | "usual">[] }
    >;
    const rows: FileRow[] = Object.entries(data).flatMap(([id, e]) => e.posts.map((p) => ({ ...p, pageUrl: fbUrl(id), usual: e.usual })));
    addFilePosts(r, rows, into);
    return true;
  } catch (e) {
    console.error("niche posts not loaded", e);
    return false;
  }
}

/** A post from a Content Radar export file (parsed in the browser). */
export interface FileRow extends Omit<RadarPost, "pageUrl" | "views" | "inter"> {
  pageUrl: string;
  usual: number;
}

/**
 * Loads posts from Content Radar export files, graded as in the file: no read, no cost.
 * Only posts of pages on the radar are kept, so each lands in its page's niche tab.
 */
export async function importFilePosts(pageId: string, rows: FileRow[]): Promise<string> {
  const r = await getRadar(pageId);
  const { n, pages, skipped } = addFilePosts(r, rows);
  await saveRadar(pageId, r);
  return `Imported ${n} posts from ${pages} pages${skipped ? ` (${skipped} skipped: their pages aren't on your radar)` : ""}`;
}

function addFilePosts(r: Radar, rows: FileRow[], into: RadarPost[] = r.posts) {
  const byUrl = new Map(r.watch.map((w) => [norm(w.url), w]));
  const have = new Set(into.map((p) => p.id));
  const pages = new Set<string>();
  let n = 0;
  let skipped = 0;
  for (const x of Array.isArray(rows) ? rows.slice(0, 5000) : []) {
    const w = x?.pageUrl ? byUrl.get(norm(String(x.pageUrl))) : undefined;
    if (!w || !x.id || !Date.parse(x.postedAt)) {
      skipped++;
      continue;
    }
    if (!w.usual && !w.seen.length && x.usual > 0) w.usual = Math.max(1, Math.round(x.usual)); // until its own reads
    if (have.has(String(x.id))) continue;
    have.add(String(x.id));
    const reactions = Number(x.reactions) || 0;
    const comments = Number(x.comments) || 0;
    const shares = Number(x.shares) || 0;
    into.push({
      id: String(x.id),
      url: String(x.url ?? ""),
      text: String(x.text ?? "").slice(0, 1500),
      image: x.image ? String(x.image) : undefined,
      video: !!x.video,
      pageUrl: w.url,
      pageName: String(x.pageName ?? w.name ?? ""),
      postedAt: new Date(x.postedAt).toISOString(),
      reactions,
      comments,
      shares,
      views: 0,
      inter: reactions + comments + shares,
      times: Math.round((Number(x.times) || 0) * 10) / 10,
      ...(w.niche ? { niche: w.niche } : {}),
    });
    pages.add(w.url);
    n++;
  }
  return { n, pages: pages.size, skipped };
}


/** Turns reading a niche's pages on or off. */
export async function setNicheOn(pageId: string, niche: string, on: boolean) {
  const r = await getRadar(pageId);
  const off = new Set(r.nicheOff ?? []);
  if (on) off.delete(niche);
  else off.add(niche);
  r.nicheOff = [...off];
  await saveRadar(pageId, r);
  return on ? `${niche}: its pages are read again` : `${niche}: its pages are not read until you turn it on (its posts stay)`;
}

/** US English Gen X / boomer nostalgia pages ("remember when") checked by hand: active, real shares. */
export const STARTER_PAGES = [
  "DoYouRememberWhen1",
  "people/Baby-Boomers-Remember-When/61592179212581",
  "people/Boomers-Zone/61550680701293",
  "people/Boomer-Memories/100088889031857",
  "people/Boomer-Memories-/61594727323084",
  "people/Remembering-the-80s-Nostalgia-overload/61594555757639",
  // Picked from Trend Radar exports (Dec 2026): US pages whose viral posts match Healthy Inner Me
  // (back-then life, grandma's ways, old-timer know-how, life stories), best first.
  "109302482070151", // The Ultimate Homestead
  "1519450588313564", // Bitecharge Buzz
  "292810297535551", // Self Sufficiency Magazine
  "671245376657431", // Rural Sprout
  "101340215710926", // Agriculture Central
  "224413971474167", // Gardening USA
  "106639436156871", // Homegrown & Homemade
  "354522044588660", // Upworthy
  "278837732170258", // Truth Teller
  "233331026868517", // Surveee
  "362126100649429", // Top 10s
  "231807496842494", // Some Amazing Facts
  "415681015196158", // Mind Blowing Facts
  "1466194963629992", // Fact Fuel
  "305142806569363", // Positive
  "101112141551899", // Mind Boggling
  "101462118095524", // Grow An Edible Garden
  "164120190128891", // Sow, Grow & Harvest
  "139862856849706", // Your Health's Care
  "343726212168706", // Healthy Harbor
];

/** Removes every page the old automatic search added. */
export async function clearAuto(pageId: string) {
  const r = await getRadar(pageId);
  const gone = new Set(r.watch.filter((w) => w.addedBy === "auto").map((w) => w.url));
  r.watch = r.watch.filter((w) => !gone.has(w.url));
  r.posts = r.posts.filter((p) => !gone.has(p.pageUrl));
  r.message = `Removed ${gone.size} pages`;
  await saveRadar(pageId, r);
  return r;
}

/** Marks a viral post as used (content taken), or clears the mark. Marks older than 90 days are dropped. */
export async function markRadarPost(pageId: string, id: string, used: boolean) {
  if (!id) return;
  const r = await getRadar(pageId);
  const u = { ...(r.used ?? {}) };
  if (used) u[id] = new Date().toISOString();
  else delete u[id];
  const cutoff = Date.now() - 90 * 864e5;
  for (const [k, at] of Object.entries(u)) if (Date.parse(at) < cutoff) delete u[k];
  r.used = u;
  await saveRadar(pageId, r, true);
}

export async function dismissSuggestions(pageId: string, url?: string) {
  const r = await getRadar(pageId);
  const no = url ? [url] : (r.suggested ?? []).map((g) => g.url);
  r.skip = [...new Set([...(r.skip ?? []), ...no.map(norm)])].slice(-500);
  r.suggested = (r.suggested ?? []).filter((g) => !no.some((u) => norm(u) === norm(g.url)));
  await saveRadar(pageId, r);
}

export async function removeWatch(pageId: string, url: string) {
  const r = await getRadar(pageId);
  r.watch = r.watch.filter((w) => w.url !== url);
  r.posts = r.posts.filter((p) => p.pageUrl !== url);
  r.skip = [...new Set([...(r.skip ?? []), norm(url)])].slice(-500);
  await saveRadar(pageId, r);
  return r;
}

/** Reads every watched page's newest posts (deeper the first time, to learn its usual). */
export async function startScan(pageId: string, niche: string = MY_NICHE): Promise<string> {
  if (!process.env.MONID_API_KEY) return "MONID_API_KEY is missing";
  const r = await getRadar(pageId);
  if (running(r)) return "The radar is already working";
  if (!r.watch.length) return "No pages to watch yet: press “Find pages like mine” first, or add a page";
  const active = r.watch.filter((w) => (w.niche ?? MY_NICHE) === niche);
  if (!active.length) return `No pages in ${niche} yet`;
  const est = active.reduce((s, w) => s + (w.seen.length < BASELINE ? 12 : 8), 0) * POSTS_CALL_USD;
  if (est > (await budgetLeft())) return `Monthly cap reached: this scan needs about $${est.toFixed(2)}. Raise the cap in Settings.`;
  const job: RadarJob = { kind: "scan", niche, id: `${pageId}-scan-${Date.now().toString(36)}`, startedAt: new Date().toISOString(), runs: [], costUsd: 0 };
  job.runs = active.map((w) => ({ pageUrl: w.url, depth: 0, done: false }));
  await Promise.all(job.runs.map((run) => start(run, () => postsRun(pageId, job.id, run.pageUrl, 0))));
  r.job = job;
  r.message = `Reading ${active.length} pages${niche === MY_NICHE ? "" : ` in ${niche}`}…`;
  await saveRadar(pageId, r);
  return r.message;
}

/** Finds pages that post content like yours: searches the opening words of your best posts. */
export async function startFind(pageId: string): Promise<string> {
  if (!process.env.MONID_API_KEY) return "MONID_API_KEY is missing";
  const page = await loadPage(pageId);
  if (!page) return "unknown page";
  const r = await getRadar(pageId);
  if (running(r)) return "The radar is already working";
  const state = await getState(pageId);
  const round = r.findRound ?? 0;
  const seeds = seedQueries(r);
  const queries = [...seeds.map((p) => ({ query: p.query, group: p.group })), ...findQueries(page, state.ownPosts, round)];
  r.seedDone = [...(r.seedDone ?? []), ...seeds.map((p) => p.id)].slice(-400);
  const est = queries.length * SEARCH_CALL_USD;
  if (est > (await budgetLeft())) return `Monthly cap reached: this needs about $${est.toFixed(2)}.`;
  const job: RadarJob = { kind: "find", id: `${pageId}-find-${Date.now().toString(36)}`, startedAt: new Date().toISOString(), runs: [], costUsd: 0 };
  r.findRound = round + 1;
  const end = new Date();
  const from = new Date(Date.now() - 14 * day);
  const d = (x: Date) => x.toISOString().slice(0, 10);
  job.runs = queries.map((q) => ({ pageUrl: "", query: q.query, group: q.group, depth: 0, done: false }));
  await Promise.all(
    job.runs.map((run, i) =>
      start(run, () =>
        startRun({
          provider: "anyapi",
          endpoint: "/facebook.search_posts",
          input: { body: { query: run.query, route: "dolphin", limit: 20, startDate: d(from), endDate: d(end), location: FIND_LOCATION, max_cost_usd: 0.02 } },
          maxCost: 0.021,
          tag: `content-finder-${pageId}`,
          idempotencyKey: `${job.id}-${i}`,
        }),
      ),
    ),
  );
  r.job = job;
  r.message = `Looking for pages like yours: ${queries.map((q) => q.query).join(" · ")}`;
  await saveRadar(pageId, r);
  return r.message;
}

const FIND_PER_CLICK = 12;
/**
 * One search per topic of your top posts (the same topics as the Pinterest keywords), a different
 * keyword of each topic every click, plus your own keywords. No AI.
 */
function findQueries(page: PageConfig, _own: OwnPostStat[], round: number): { query: string; group: string }[] {
  const groups = new Map<string, string[]>();
  for (const k of parseText(DEFAULT_PIN_TEXT)) groups.set(k.group, [...(groups.get(k.group) ?? []), k.query]);
  const out: { query: string; group: string }[] = [];
  for (const [group, qs] of groups) out.push({ group, query: qs[round % qs.length] });
  const own = page.keywords.filter(Boolean);
  if (own.length) out.push({ group: "Your keywords", query: own[round % own.length] });
  return out.slice(0, FIND_PER_CLICK + 1);
}

const SEEDS_PER_CLICK = 6;
/**
 * The best posts of the pages YOU added (most times their usual, last 7 days, not searched before):
 * their opening words find other pages posting the same or very similar viral content.
 */
function seedQueries(r: Radar): { id: string; query: string; group: string }[] {
  const mine = new Set(r.watch.filter((w) => w.addedBy === "you").map((w) => norm(w.url)));
  const done = new Set(r.seedDone ?? []);
  const out: { id: string; query: string; group: string }[] = [];
  const perPage = new Map<string, number>();
  const best = r.posts.filter((p) => mine.has(norm(p.pageUrl)) && !done.has(p.id) && p.times >= 2).sort((a, b) => b.times - a.times);
  for (const p of best) {
    if (out.length >= SEEDS_PER_CLICK) break;
    const k = norm(p.pageUrl);
    if ((perPage.get(k) ?? 0) >= 2) continue; // spread over your pages
    const words = p.text.replace(/https?:\/\/\S+/g, " ").replace(/[^\p{L}\p{N}\s']/gu, " ").split(/\s+/).filter(Boolean).slice(0, 8);
    if (words.length < 4) continue;
    const query = words.join(" ");
    if (out.some((o) => o.query.toLowerCase() === query.toLowerCase())) continue;
    perPage.set(k, (perPage.get(k) ?? 0) + 1);
    out.push({ id: p.id, query, group: `Like ${p.pageName || "your page"}` });
  }
  return out;
}

const FAITH = /\b(god|jesus|lord|amen|pray|prayers?|praying|bible|christ|scripture|holy|blessings?|heaven)\b/gi;

/** Moves the radar's job on for up to `budgetMs`. Called by the page every 15 s and by the schedule. */
export async function stepRadar(pageId: string, budgetMs = 45_000): Promise<string> {
  const t0 = Date.now();
  const r = await getRadar(pageId);
  const job = r.job;
  if (!job) return r.message ?? "idle";
  if (job.busyUntil && job.busyUntil > Date.now()) return r.message ?? "working…";
  job.busyUntil = Date.now() + budgetMs + 60_000; // room for the last round's reads (sync, up to ~15 s)
  await saveRadar(pageId, r);
  const fresh = Date.now() - FRESH_DAYS * day;
  const refresh = Date.now() - REFRESH_DAYS * day;
  const byUrl = new Map(r.watch.map((w) => [norm(w.url), w]));
  const ownUrl = (await loadPage(pageId))?.url;
  let added = 0;

  while (Date.now() - t0 < budgetMs) {
    const open = job.runs.filter((x) => !x.done && x.runId);
    if (!open.length) break;
    // Next reads are started together after the round (each takes ~5 s; one by one they ran past Vercel's limit).
    const next: Promise<void>[] = [];
    for (const run of open) {
      if (Date.now() - t0 > budgetMs) break; // the rest waits for the next step; progress so far is saved
      let res: MonidRun;
      try {
        res = await getRun(run.runId!);
      } catch {
        continue;
      }
      if (!isTerminal(res)) continue;
      run.done = true;
      job.costUsd += res.cost?.value ?? 0;
      run.error = runError(res);
      if (run.error) continue;
      if (job.kind === "find") {
        // Pages behind English posts like yours that did really well are suggested (you add them).
        // Faith-heavy posts and pages you said no to are left out.
        const sug = r.suggested ?? [];
        const skip = new Set(r.skip ?? []);
        const topic = run.group ?? run.query ?? "";
        for (const a of searchAuthors(res.output)) {
          if (a.inter < MIN_AUTHOR_INTER || byUrl.has(norm(a.url)) || skip.has(norm(a.url)) || (ownUrl && norm(a.url) === norm(ownUrl))) continue;
          if ((a.text.match(FAITH) ?? []).length >= 2) continue;
          const old = sug.find((g) => norm(g.url) === norm(a.url));
          if (old) {
            if (!old.topics?.includes(topic)) {
              old.topics = [...(old.topics ?? []), topic];
              old.hits = (old.hits ?? 1) + 1;
            }
            if (a.inter > old.inter) Object.assign(old, { inter: a.inter, text: a.text, name: a.name || old.name });
          } else {
            sug.push({ ...a, hits: 1, topics: [topic] });
            added++;
          }
        }
        // Pages found under several of your topics first, then the biggest post.
        r.suggested = sug.sort((a, b) => (b.hits ?? 1) - (a.hits ?? 1) || b.inter - a.inter).slice(0, 40);
        continue;
      }
      const w = byUrl.get(norm(run.pageUrl));
      if (!w) continue;
      const { posts, cursor } = pagePosts(res.output, w.url);
      if (posts[0]?.pageName) w.name = posts[0].pageName;
      const have = new Set(w.seen.map((s) => s.id));
      for (const p of posts) {
        const s = w.seen.find((x) => x.id === p.id);
        if (s) s.inter = p.inter;
        else w.seen.push({ id: p.id, inter: p.inter, at: p.postedAt });
        // Graded right away with the page's usual, so it shows while the scan goes on.
        const u = w.usual ?? (w.seen.length >= 5 ? Math.max(1, Math.round(median(w.seen.slice(0, BASELINE).map((x) => x.inter)))) : 0);
        if (u) p.times = Math.round((p.inter / u) * 10) / 10;
        r.posts = r.posts.filter((x) => x.id !== p.id);
        if (Date.parse(p.postedAt) > Date.now() - KEEP_DAYS * day) r.posts.push(p);
      }
      w.seen.sort((a, b) => b.at.localeCompare(a.at));
      w.seen = w.seen.slice(0, SEEN_KEEP);
      w.lastScan = new Date().toISOString();
      const oldest = posts.length ? Math.min(...posts.map((p) => Date.parse(p.postedAt))) : 0;
      // Already-read posts older than 2 days: the rest of the window was read on an earlier scan.
      const allKnown = posts.length > 0 && posts.every((p) => have.has(p.id)) && oldest < refresh;
      const needBaseline = w.seen.length < BASELINE && run.depth < MAX_READS;
      const needFresh = oldest > fresh && run.depth < MAX_READS;
      if (cursor && posts.length && !allKnown && (needBaseline || needFresh)) {
        const more: RadarRun = { pageUrl: w.url, depth: run.depth + 1, done: false };
        job.runs.push(more);
        next.push(start(more, () => postsRun(pageId, job.id, w.url, more.depth, cursor)));
      } else {
        // Stopped: true when the limit, not the 7-day line or the page's end, stopped it.
        w.cover = { posts: 0, cut: !!cursor && posts.length > 0 && !allKnown && oldest > fresh && run.depth >= MAX_READS };
      }
    }
    await Promise.all(next);
    if (job.runs.some((x) => !x.done) && Date.now() - t0 < budgetMs) await sleep(3000);
  }

  if (added) job.found = (job.found ?? 0) + added;

  const left = job.runs.filter((x) => !x.done).length;
  const tooOld = Date.now() - Date.parse(job.startedAt) > 60 * 6e4;
  if (left && !tooOld) {
    job.busyUntil = undefined;
    if (job.kind === "find") r.message = `Looking for pages like yours: ${left} of ${job.runs.length} searches still running (1-5 min each)`;
    else {
      // Which pages are still being read, and how far back they are.
      const open = r.watch.filter((w) => job.runs.some((x) => !x.done && norm(x.pageUrl) === norm(w.url)));
      const back = (w: WatchPage) => {
        const ps = r.posts.filter((p) => norm(p.pageUrl) === norm(w.url));
        return ps.length ? new Date(Math.min(...ps.map((p) => Date.parse(p.postedAt)))).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "";
      };
      r.posts.sort((a, b) => b.times - a.times);
      r.message =
        `Read ${inJob(r.watch, job).length - open.length} of ${inJob(r.watch, job).length} pages (${job.runs.filter((x) => x.done).length} reads). New posts show below as they come in.` +
        (open.length ? ` Still reading: ${open.slice(0, 3).map((w) => `${w.name || short(w.url)}${back(w) ? ` (back to ${back(w)})` : ""}`).join(", ")}${open.length > 3 ? ` +${open.length - 3} more` : ""}` : "");
    }
    await saveRadar(pageId, r);
    return r.message;
  }

  // Done: usuals, grades, cost.
  await addSpend([{ kind: "monid", usd: job.costUsd, note: `radar ${job.kind}` }]);
  const failed = job.runs.filter((x) => x.error).length;
  if (job.kind === "scan") {
    for (const w of r.watch) {
      const base = w.seen.slice(0, BASELINE).map((s) => s.inter);
      w.usual = base.length >= 5 ? Math.max(1, Math.round(median(base))) : w.usual; // else the file's usual, if any
      const errs = job.runs.filter((x) => norm(x.pageUrl) === norm(w.url) && x.error);
      w.error = errs.length && !w.seen.length ? errs[0].error : undefined;
      const mine = r.posts.filter((p) => norm(p.pageUrl) === norm(w.url) && Date.parse(p.postedAt) > fresh);
      const back = mine.length ? new Date(Math.min(...mine.map((p) => Date.parse(p.postedAt)))).toISOString() : undefined;
      w.cover = { posts: mine.length, back, cut: !!w.cover?.cut };
    }
    const usual = new Map(r.watch.map((w) => [norm(w.url), w.usual]));
    r.posts = r.posts
      .filter((p) => Date.parse(p.postedAt) > Date.now() - KEEP_DAYS * day && usual.has(norm(p.pageUrl)))
      .map((p) => {
        const u = usual.get(norm(p.pageUrl));
        return { ...p, times: u ? Math.round((p.inter / u) * 10) / 10 : p.times };
      })
      .sort((a, b) => b.times - a.times);
    const allFailed = failed > 0 && failed === job.runs.length;
    const why = job.runs.find((x) => x.error)?.error ?? "";
    const wallet = /wallet|balance|insufficient|402/i.test(why);
    // When every read failed (e.g. the Monid wallet was empty), the daily job tries again next time.
    if (!allFailed) {
      // The daily read (My page) waits 20 hours after the last one; a niche read keeps its own date.
      if ((job.niche ?? MY_NICHE) === MY_NICHE) r.lastScanAt = new Date().toISOString();
      else r.nicheReadAt = { ...(r.nicheReadAt ?? {}), [job.niche!]: new Date().toISOString() };
    }
    r.message = allFailed
      ? `No page could be read${wallet ? ": your Monid wallet is empty. Top it up, then press “Read pages now”" : `: ${why.slice(0, 160)}`}`
      : `Read ${inJob(r.watch, job).length} pages${(job.niche ?? MY_NICHE) === MY_NICHE ? "" : ` in ${job.niche}`}: ${r.posts.filter((p) => p.times >= 2).length} posts at 2× their page's usual or more${failed ? ` (${failed} reads failed${wallet ? ": Monid wallet empty" : ""})` : ""} · $${job.costUsd.toFixed(3)}`;
  } else {
    r.lastFindAt = new Date().toISOString();
    r.message = `Found ${r.suggested?.length ?? 0} US pages with posts like yours: check them below and add the ones that fit${failed ? ` (${failed} searches failed)` : ""}`;
  }
  const thenScan = job.kind === "find" && job.thenScan && r.watch.length;
  r.job = undefined;
  await saveRadar(pageId, r);
  if (thenScan) return `${r.message}. ${await startScan(pageId)}`;
  return r.message ?? "done";
}

/** Ends a running read now: posts already read are kept and graded, unread pages wait for the next read. */
export async function stopRadar(pageId: string): Promise<string> {
  const r = await getRadar(pageId);
  if (!r.job) return r.message ?? "Nothing is running";
  for (const run of r.job.runs) if (!run.done) run.done = true;
  r.job.busyUntil = undefined;
  await saveRadar(pageId, r);
  return stepRadar(pageId, 0);
}

/** Saves a fresh radar state. */
export { saveRadar };
