import { addSpend, getConfig, getSpend, readJson, writeJson } from "./store";
import { getRun, isTerminal, runError, startRun, type MonidRun } from "./monid";

/**
 * Pinterest search: pins for your keywords, ranked by saves + likes.
 * Monid everyinfra /pinterest/search returns save_count and reaction_count per pin.
 */
export interface PinItem {
  id: string;
  url: string;
  title: string;
  text: string;
  image: string;
  saves: number;
  likes: number;
  comments: number;
  score: number;
  postedAt?: string;
  author: string;
  board?: string;
  link?: string;
  video: boolean;
  query: string;
  foundAt: string;
}

export interface PinterestState {
  items: PinItem[];
  queries: string[];
  lastAt?: string;
  message?: string;
}

export const DEFAULT_PIN_QUERIES = [
  "grandma kitchen tips",
  "old fashioned wisdom",
  "things from the old days",
  "grandma's rules",
  "frugal living tips grandma",
  "manners we were taught",
  "home remedies grandma",
  "remember when nostalgia",
];

const MAX_QUERIES = 12;
const PER_QUERY = 50;
const EST_PER_QUERY = 0.0035; // $0.001389 per 20 rows
const KEEP = 500;

const path = (pageId: string) => `pages/${pageId}/pinterest.json`;

export async function getPinterest(pageId: string): Promise<PinterestState> {
  const s = await readJson<PinterestState>(path(pageId), { items: [], queries: [] });
  return { items: s.items ?? [], queries: s.queries?.length ? s.queries : DEFAULT_PIN_QUERIES, lastAt: s.lastAt, message: s.message };
}

const num = (v: unknown) => (typeof v === "number" && isFinite(v) ? v : typeof v === "string" && v.trim() ? Number(v.replace(/[^\d.]/g, "")) || 0 : 0);
const str = (v: unknown) => (typeof v === "string" ? v : "");

function parse(run: MonidRun, query: string): PinItem[] {
  const out = run.output as { results?: unknown[] } | unknown[] | undefined;
  const rows = (Array.isArray(out) ? out : out?.results) ?? [];
  const now = new Date().toISOString();
  return rows.flatMap((x) => {
    const r = x as Record<string, unknown>;
    const id = str(r.id) || str(r.url);
    if (!id) return [];
    const saves = num(r.save_count) || num(r.repin_count);
    const likes = num(r.reaction_count);
    return [
      {
        id,
        url: str(r.url),
        title: str(r.title),
        text: str(r.text) || str(r.alt_text),
        image: str(r.image_url),
        saves,
        likes,
        comments: num(r.comment_count),
        score: saves + likes,
        postedAt: str(r.posted_at) || undefined,
        author: str(r.author_name) || str(r.author_username),
        board: str(r.board_name) || undefined,
        link: str(r.external_link) || undefined,
        video: /video/i.test(str(r.media_type)),
        query,
        foundAt: now,
      },
    ];
  });
}

const parseQueries = (raw: string | string[] | undefined) =>
  [...new Set((Array.isArray(raw) ? raw : (raw ?? "").split(/[\n,]+/)).map((q) => q.trim().toLowerCase()).filter(Boolean))].slice(0, MAX_QUERIES);

/** Search Pinterest for each keyword (in parallel), merge with earlier results, rank by saves + likes. */
export async function searchPins(pageId: string, raw?: string | string[]): Promise<string> {
  const s = await getPinterest(pageId);
  const queries = raw !== undefined ? parseQueries(raw) : s.queries;
  if (!queries.length) return "Type at least one keyword.";
  const [cfg, spend] = await Promise.all([getConfig(), getSpend()]);
  const est = queries.length * EST_PER_QUERY;
  if (est > cfg.monthlyCapUsd - spend.totalUsd) return `Monthly cap reached: this search needs about $${est.toFixed(3)}.`;

  const stamp = Date.now().toString(36);
  const runs = await Promise.all(
    queries.map(async (q, i) => {
      try {
        let r = await startRun({
          provider: "everyinfra",
          endpoint: "/pinterest/search",
          input: { body: { keyword: q, limit: PER_QUERY } },
          maxCost: 0.01,
          tag: `content-finder-${pageId}`,
          idempotencyKey: `${pageId}-pin-${stamp}-${i}`,
        });
        const t0 = Date.now();
        while (r.runId && !isTerminal(r) && Date.now() - t0 < 150_000) {
          await new Promise((res) => setTimeout(res, 3000));
          r = await getRun(r.runId);
        }
        return { q, r };
      } catch (e) {
        return { q, err: e instanceof Error ? e.message : String(e) };
      }
    }),
  );

  let cost = 0;
  const fresh: PinItem[] = [];
  const failed: string[] = [];
  for (const x of runs) {
    if ("err" in x) { failed.push(x.q); continue; }
    cost += x.r.cost?.value ?? 0;
    if (!isTerminal(x.r) || runError(x.r)) { failed.push(x.q); continue; }
    fresh.push(...parse(x.r, x.q));
  }
  if (cost > 0) await addSpend([{ kind: "monid", usd: cost, note: `pinterest: ${queries.join(", ")}` }]);

  const byKey = new Map<string, PinItem>();
  for (const p of [...s.items, ...fresh]) {
    const k = p.image || p.id;
    const old = byKey.get(k);
    if (!old || p.score >= old.score) byKey.set(k, old ? { ...p, foundAt: old.foundAt } : p);
  }
  const items = [...byKey.values()].sort((a, b) => b.score - a.score).slice(0, KEEP);
  const message =
    `Found ${fresh.length} pins for ${queries.length - failed.length} keyword${queries.length - failed.length === 1 ? "" : "s"} · $${cost.toFixed(3)}` +
    (failed.length ? ` · failed: ${failed.join(", ")}` : "");
  await writeJson(path(pageId), { items, queries, lastAt: new Date().toISOString(), message } satisfies PinterestState);
  return message;
}

export async function clearPins(pageId: string) {
  const s = await getPinterest(pageId);
  await writeJson(path(pageId), { ...s, items: [], message: "" });
}
