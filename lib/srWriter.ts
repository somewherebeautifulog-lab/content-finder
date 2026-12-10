import { del, get, put } from "@vercel/blob";
import { z } from "zod";
import { kieJson } from "./kie";
import { appOrigin, checkImage, srRefs, startImage, stampLogo } from "./kieImage";
import type { Part } from "./llm";
import type { PostDraft } from "./postText";
import { readJson, writeJson } from "./store";
import { SR_RULES } from "./srRules";
import { buildSrPrompt, type SrImageSpec } from "./srPrompt";

const LAYOUTS = ["", "Listicle grid", "Callout diagram", "Cutaway scene + legend", "Panel grid", "Hero banner + icon list"];

const schema = z.object({
  title: z.string().describe("Short name of the post"),
  layout: z.enum(["1", "2", "3", "4", "5"]).describe("Layout number from the rules"),
  headline: z.string().describe("ALL CAPS, 2 short lines; put a line break as \\n between the lines"),
  headColors: z.string().describe("How to color the headline words (forest/teal-green, near-black, deep burgundy)"),
  subtitle: z.string(),
  subject: z.string().describe("Layout 2: the central illustration. Empty string otherwise"),
  scene: z.string().describe("Layouts 3 and 5: the large scene to paint. Empty string otherwise"),
  badges: z.string().describe("Layout 3: where each numbered badge sits in the scene. Empty string otherwise"),
  items: z.array(z.object({ title: z.string(), text: z.string().describe("Short line, empty string if none"), illustration: z.string().describe("What to paint for this item") })),
  closing: z.string().describe("Closing question in the bottom bar"),
  health: z.boolean().describe("True for health symptom or body topics"),
  caption: z.string().describe("The full caption, paragraphs separated by blank lines, last line = the closing question"),
  firstComment: z.string().describe("Empty string if there is no genuinely good extra fact"),
  changes: z.array(z.string()).describe("What you changed from the source and why, in plain words"),
  similarTo: z.string().describe("Title of a recent post that this overlaps with, empty string if none"),
});

/** Light version of the pipeline's caption_check: fixes em dashes and reports length. */
function checkCaption(c: string): { caption: string; notes: string[] } {
  const caption = c.replace(/\s*[—–]\s*/g, " - ").replace(/!/g, ".").trim();
  const words = caption.split(/\s+/).filter(Boolean).length;
  const notes: string[] = [];
  if (words < 300 || words > 520) notes.push(`Caption is ${words} words (target 330-470).`);
  return { caption, notes };
}

const imgPath = (pageId: string, id: string) => `pages/${pageId}/images/${id}.png`;
const draftsFile = (pageId: string) => `pages/${pageId}/drafts.json`;

async function updateDraft(pageId: string, id: string, fn: (d: PostDraft) => PostDraft): Promise<PostDraft | undefined> {
  const all = await readJson<PostDraft[]>(draftsFile(pageId), []);
  const i = all.findIndex((d) => d.id === id);
  if (i < 0) return;
  all[i] = fn(all[i]);
  await writeJson(draftsFile(pageId), all);
  return all[i];
}

/** Writes the SR post (text via Claude on Kie) and starts its image. */
export async function writeSrDraft(args: { intro: string; parts: Part[]; source: PostDraft["source"] }): Promise<PostDraft> {
  const parts: Part[] = [{ type: "text", text: `${SR_RULES}\n\n${args.intro}` }, ...args.parts];
  const { data, model } = await kieJson({ schema, parts, maxTokens: 16000 });
  const items = data.items.slice(0, 15);
  const spec: SrImageSpec = {
    layout: Number(data.layout) as SrImageSpec["layout"],
    headline: data.headline.toUpperCase(),
    headColors: data.headColors,
    subtitle: data.subtitle,
    subject: data.subject,
    scene: data.scene,
    badges: data.badges,
    items,
    closing: data.closing,
    health: data.health,
  };
  const { caption, notes } = checkCaption(data.caption);
  const prompt = buildSrPrompt(spec);
  const now = new Date().toISOString();
  const draft: PostDraft = {
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    target: "SR",
    source: args.source,
    title: data.title,
    layout: `${data.layout} - ${LAYOUTS[Number(data.layout)]}`,
    headline: spec.headline.replace(/\n/g, " / "),
    subheadline: data.subtitle || undefined,
    items: items.map((it) => ({ label: it.title, drawing: it.illustration, line: it.text })),
    banner: data.closing,
    changes: [...data.changes, ...notes],
    similarTo: data.similarTo || undefined,
    costUsd: 0,
    model,
    sr: { caption, firstComment: data.firstComment.replace(/\s*[—–]\s*/g, " - ").trim() || undefined, prompt },
    createdAt: now,
  };
  try {
    const taskId = await startImage(prompt, srRefs(appOrigin()));
    draft.sr!.image = { state: "waiting", taskId, startedAt: now, v: 1 };
  } catch (e) {
    draft.sr!.image = { state: "failed", startedAt: now, error: e instanceof Error ? e.message : String(e), v: 0 };
  }
  return draft;
}

/** Checks the draft's image; when Kie is done, stamps the logo and stores it. */
export async function pollSrImage(pageId: string, id: string): Promise<PostDraft | undefined> {
  const all = await readJson<PostDraft[]>(draftsFile(pageId), []);
  const d = all.find((x) => x.id === id);
  const img = d?.sr?.image;
  if (!d || !img || img.state !== "waiting" || !img.taskId) return d;
  const r = await checkImage(img.taskId);
  if (r.state === "waiting") {
    if (Date.now() - Date.parse(img.startedAt) < 25 * 60_000) return d;
    return updateDraft(pageId, id, (x) => ({ ...x, sr: { ...x.sr!, image: { ...img, state: "failed", error: "Kie.ai took more than 25 minutes. Try a new image." } } }));
  }
  if (r.state === "fail" || !r.url) return updateDraft(pageId, id, (x) => ({ ...x, sr: { ...x.sr!, image: { ...img, state: "failed", error: r.error } } }));
  try {
    const { png, note } = await stampLogo(r.url, appOrigin());
    await put(imgPath(pageId, id), png, { access: "private", addRandomSuffix: false, allowOverwrite: true, contentType: "image/png" });
    return updateDraft(pageId, id, (x) => ({ ...x, sr: { ...x.sr!, image: { ...img, state: "done", note, error: undefined } } }));
  } catch (e) {
    return updateDraft(pageId, id, (x) => ({ ...x, sr: { ...x.sr!, image: { ...img, state: "failed", error: `Stamping the logo failed: ${e instanceof Error ? e.message : e}` } } }));
  }
}

/** Starts a new image for the same post (same prompt). */
export async function rerollSrImage(pageId: string, id: string): Promise<PostDraft | undefined> {
  const all = await readJson<PostDraft[]>(draftsFile(pageId), []);
  const d = all.find((x) => x.id === id);
  if (!d?.sr) return d;
  const now = new Date().toISOString();
  const v = (d.sr.image?.v ?? 0) + 1;
  let image: NonNullable<PostDraft["sr"]>["image"];
  try {
    image = { state: "waiting", taskId: await startImage(d.sr.prompt, srRefs(appOrigin())), startedAt: now, v };
  } catch (e) {
    image = { state: "failed", startedAt: now, error: e instanceof Error ? e.message : String(e), v: d.sr.image?.v ?? 0 };
  }
  return updateDraft(pageId, id, (x) => ({ ...x, sr: { ...x.sr!, image } }));
}

/** The stamped image, for the browser. */
export async function srImage(pageId: string, id: string) {
  const res = await get(imgPath(pageId, id), { access: "private", useCache: false }).catch(() => null);
  return res?.stream ?? null;
}

export const deleteSrImage = (pageId: string, id: string) => del(imgPath(pageId, id)).catch(() => undefined);
