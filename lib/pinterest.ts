import { addSpend, getConfig, getSpend, readJson, writeJson } from "./store";
import { getRun, isTerminal, runError, startRun, type MonidRun } from "./monid";
import { DEFAULT_PIN_TEXT, currentText, parseText } from "./pinKeywords";

export { DEFAULT_PIN_TEXT, parseText };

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
  /** Real Pinterest links (the pin url from the data source does not open). */
  boardUrl?: string;
  authorUrl?: string;
  /** All images of a carousel pin. */
  images?: string[];
  link?: string;
  video: boolean;
  query: string;
  group?: string;
  foundAt: string;
  /** Set when the user copied or downloaded it: the content is taken. */
  usedAt?: string;
}

export interface PinterestState {
  items: PinItem[];
  queries: string[];
  /** The keyword box as the user left it, group headings included. */
  queryText: string;
  lastAt?: string;
  message?: string;
  /** Keywords searched at least once (lower case), so "Search new" can skip them. */
  searched?: string[];
}

const key = (q: string) => q.trim().toLowerCase();

export const MAX_QUERIES = 200;
export const EST_PER_QUERY = 0.0035; // $0.001389 per 20 rows, 50 rows each
const BATCH = 12;
const PER_QUERY = 50;
const KEEP = 2500;

const path = (pageId: string) => `pages/${pageId}/pinterest.json`;

export async function getPinterest(pageId: string): Promise<PinterestState> {
  const s = await readJson<Partial<PinterestState>>(path(pageId), {});
  const queryText = currentText(s.queryText);
  const items = s.items ?? [];
  // Older saves have no list: count a keyword as searched if pins were found for it.
  const searched = [...new Set([...(s.searched ?? []), ...items.map((p) => key(p.query))])];
  return { items, queries: parseText(queryText).map((q) => q.query), queryText, lastAt: s.lastAt, message: s.message, searched };
}

const num = (v: unknown) => (typeof v === "number" && isFinite(v) ? v : typeof v === "string" && v.trim() ? Number(v.replace(/[^\d.]/g, "")) || 0 : 0);
const str = (v: unknown) => (typeof v === "string" ? v : "");

function parse(run: MonidRun, query: string, group: string): PinItem[] {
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
        text: str(r.text) || str(r.alt_text) || str(r.link_title),
        image: str(r.image_url),
        saves,
        likes,
        comments: num(r.comment_count),
        score: saves + likes,
        postedAt: str(r.posted_at) || undefined,
        author: str(r.author_name) || str(r.author_username),
        board: str(r.board_name) || undefined,
        boardUrl: str(r.board_url) || undefined,
        authorUrl: str(r.author_url) || undefined,
        images: Array.isArray(r.image_urls) && r.image_urls.length > 1 ? (r.image_urls as unknown[]).map(str).filter(Boolean) : undefined,
        link: str(r.external_link) || undefined,
        video: /video/i.test(str(r.media_type)),
        query,
        group: group || undefined,
        foundAt: now,
      },
    ];
  });
}

async function runOne(pageId: string, q: string, key: string) {
  let r = await startRun({
    provider: "everyinfra",
    endpoint: "/pinterest/search",
    input: { body: { keyword: q, limit: PER_QUERY } },
    maxCost: 0.01,
    tag: `content-finder-${pageId}`,
    idempotencyKey: key,
  });
  const t0 = Date.now();
  while (r.runId && !isTerminal(r) && Date.now() - t0 < 90_000) {
    await new Promise((res) => setTimeout(res, 3000));
    r = await getRun(r.runId);
  }
  return r;
}

/**
 * Search Pinterest for each keyword in `text` (12 at a time), merge with earlier results,
 * rank by saves + likes. `text` is the keyword box; `only` limits the search to one group
 * while still saving the whole box.
 */
export async function searchPins(pageId: string, text?: string, only?: string, onlyNew = false): Promise<string> {
  const s = await getPinterest(pageId);
  const box = text ?? s.queryText;
  const done = new Set(s.searched);
  const list = parseText(box)
    .filter((q) => (only === undefined || q.group === only) && (!onlyNew || !done.has(key(q.query))))
    .slice(0, MAX_QUERIES);
  if (!list.length) return onlyNew ? "No new keywords: every keyword has been searched already." : "Type at least one keyword.";
  const [cfg, spend] = await Promise.all([getConfig(), getSpend()]);
  const est = list.length * EST_PER_QUERY;
  if (est > cfg.monthlyCapUsd - spend.totalUsd) return `Monthly cap reached: this search needs about $${est.toFixed(2)}.`;

  const stamp = Date.now().toString(36);
  let cost = 0;
  const fresh: PinItem[] = [];
  const failed: string[] = [];
  const t0 = Date.now();
  let skipped = 0;
  for (let i = 0; i < list.length; i += BATCH) {
    // Stay well inside the 300 s function limit: leave the rest for the next press.
    if (Date.now() - t0 > 170_000) { skipped = list.length - i; break; }
    const batch = list.slice(i, i + BATCH);
    const runs = await Promise.all(
      batch.map(async ({ query, group }, j) => {
        try {
          return { query, group, r: await runOne(pageId, query, `${pageId}-pin-${stamp}-${i + j}`) };
        } catch (e) {
          return { query, group, err: e instanceof Error ? e.message : String(e) };
        }
      }),
    );
    for (const x of runs) {
      if ("err" in x) { failed.push(x.query); continue; }
      cost += x.r.cost?.value ?? 0;
      if (!isTerminal(x.r) || runError(x.r)) { failed.push(x.query); continue; }
      fresh.push(...parse(x.r, x.query, x.group));
    }
  }
  if (cost > 0) await addSpend([{ kind: "monid", usd: cost, note: `pinterest: ${list.length} keywords${only ? ` (${only})` : ""}` }]);

  const byKey = new Map<string, PinItem>();
  for (const p of [...s.items, ...fresh]) {
    const k = p.image || p.id;
    const old = byKey.get(k);
    if (!old || p.score >= old.score) byKey.set(k, old ? { ...p, foundAt: old.foundAt, usedAt: old.usedAt ?? p.usedAt } : p);
    else if (p.usedAt && !old.usedAt) byKey.set(k, { ...old, usedAt: p.usedAt });
  }
  const items = [...byKey.values()].sort((a, b) => b.score - a.score).slice(0, KEEP);
  const ok = list.length - failed.length - skipped;
  const message =
    `Found ${fresh.length} pins for ${ok} keyword${ok === 1 ? "" : "s"}${only ? ` in “${only}”` : ""} · $${cost.toFixed(3)}` +
    (failed.length ? ` · failed: ${failed.slice(0, 5).join(", ")}${failed.length > 5 ? ` +${failed.length - 5} more` : ""}` : "") +
    (skipped ? ` · ${skipped} keywords not searched yet (time limit): search their groups one by one` : "");
  await writeJson(path(pageId), {
    items,
    queries: parseText(box).map((q) => q.query),
    queryText: box,
    lastAt: new Date().toISOString(),
    message,
    searched: [...new Set([...(s.searched ?? []), ...list.slice(0, list.length - skipped).filter((q) => !failed.includes(q.query)).map((q) => key(q.query))])],
  } satisfies PinterestState);
  return message;
}

/** Marks a pin (and any copy of the same image) as used, or clears the mark. */
export async function markPin(pageId: string, id: string, used: boolean) {
  const s = await getPinterest(pageId);
  const hit = s.items.find((p) => p.id === id);
  if (!hit) return;
  const key = hit.image || hit.id;
  const at = used ? new Date().toISOString() : undefined;
  const items = s.items.map((p) => ((p.image || p.id) === key ? { ...p, usedAt: at } : p));
  await writeJson(path(pageId), { ...s, items });
}

/** Keeps the pins marked as used, so they stay marked if they turn up again. */
export async function clearPins(pageId: string) {
  const s = await getPinterest(pageId);
  await writeJson(path(pageId), { ...s, items: s.items.filter((p) => p.usedAt), message: "" });
}
