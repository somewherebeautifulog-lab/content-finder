import { z } from "zod";
import { askJson, type Part } from "./llm";
import { hasKie, kieJson } from "./kie";
import { deleteSrImage, writeSrDraft } from "./srWriter";
import { addSpend, getConfig, getSpend, readJson, writeJson } from "./store";

import { TARGETS, type PostDraft, type Target } from "./postText";
export { TARGETS, draftText, type PostDraft, type Target } from "./postText";

const KEEP = 400;
const POST_MODEL = "claude-opus-5-5";
const EST_USD = 0.15; // one post, Opus with an image, worst case

const file = (pageId: string) => `pages/${pageId}/drafts.json`;
export const getDrafts = (pageId: string) => readJson<PostDraft[]>(file(pageId), []);

export async function deleteDraft(pageId: string, id: string) {
  const all = await getDrafts(pageId);
  await writeJson(file(pageId), all.filter((d) => d.id !== id));
  if (all.find((d) => d.id === id)?.sr) await deleteSrImage(pageId, id);
}

const schema = z.object({
  title: z.string().describe("Short name of the post, as it would appear on the board"),
  layout: z.string().describe("One or two sentences: background color, headline look, grid/list/table/chart, icon style, banner color"),
  headline: z.string(),
  subheadline: z.string().describe("Empty string if none"),
  items: z
    .array(z.object({ label: z.string(), drawing: z.string().describe("What the small illustration shows"), line: z.string().describe("Short explanation line, can be empty") }))
    .describe("3 to 70 items"),
  closing: z.string().describe("Closing line or highlight card above the banner, empty string if none"),
  banner: z.string().describe("Engagement question for the bottom banner"),
  changes: z.array(z.string()).describe("What you changed from the source and why: removed watermarks/brands/people, fixed or removed claims, new items, softened lines"),
  spacing: z.string().describe("Posting advice: timing, and how many days to keep it from similar posts listed as recent"),
  similarTo: z.string().describe("Title of a recent post on this page that this overlaps with, empty string if none"),
});

const RULES = `You turn a viral post found on another page into an ORIGINAL post for one of the owner's Facebook pages. The owner makes the image in an image generator from your output, so write it as a ready prompt.

The pages:
- HIM = Healthy Inner Me: US audience 50+, boomers and Gen X. Old-fashioned wisdom, how we were raised, grandma's rules, manners, nostalgia and then vs now, generations, nature folklore, cats and dogs, health explained simply, home and kitchen tips, holidays. Warm, a little funny. People may appear in illustrations.
- SR = Soundness Roots: older women. Practical tips, animal facts, pets, relationships and life lessons, holidays. Illustrations show ONLY objects and animals, never people, monks or faces on objects. Style: flat 2D vector cartoon, extra thick even dark outlines, flat colors with one hard-edged shadow, no texture, 4:5 1080x1350, empty 80 px strip at top and bottom for the logo.
- SW = Stickman Wisdom: life lessons and quotes. Every item gets its own small black stickman scene; yellow highlight box behind the headline.

Rules (always):
- Never copy the source wording or its exact look and order. Rewrite every line; change the layout if needed (grid, list, two columns, table, chart, timeline, then vs now, do vs don't, body map). Add something useful the source lacks (tips, a "what helps" strip, a funny last item).
- Remove watermarks, page names, logos, website links, "follow us", brand names and trademarks, and real photos of people.
- Fact-check. Drop or fix false, exaggerated or unsourced claims, especially health ones (no cures, no "detox", no "melts plaque"). Add "talk to your doctor" or a safety note where it matters (988 for crisis, 911 for heart attack/stroke, pet toxins).
- Soften lines that are manipulative, blaming, preachy, too intimate or could start fights in the comments. Avoid politics.
- American English. Headline under about 10 words; put the rest in a subheadline. Numbered headlines are good.
- Keep each line short so it fits on a phone. 6-12 items for lists; up to 60 for "how cooked"-style charts.
- Banner = one question that invites stories in the comments.
- If a recent post on this page is close, say so in similarTo and give this one a clearly different angle.
- In "changes", tell the owner briefly and concretely what you changed and why. Plain words, no jargon.`;

/** Writes one post prompt from a viral post (text + its image) for the chosen page. */
export async function makePost(
  pageId: string,
  target: Target,
  source: PostDraft["source"],
  note?: string,
): Promise<{ draft?: PostDraft; error?: string }> {
  if (!TARGETS[target]) return { error: "Choose HIM, SR or SW" };
  if (!hasKie() && !process.env.ANTHROPIC_API_KEY)
    return { error: "The AI writer needs a key: add KIE_API_KEY (your Kie.ai key) in Vercel → Project → Settings → Environment Variables, then redeploy." };
  const [cfg, spend, all] = await Promise.all([getConfig(), getSpend(), getDrafts(pageId)]);
  if (!hasKie() && cfg.monthlyCapUsd - spend.totalUsd < EST_USD) return { error: "Monthly cap reached. Raise it in Settings." };

  const recent = all
    .filter((d) => d.target === target)
    .slice(0, 60)
    .map((d) => `- ${d.title} (${d.createdAt.slice(0, 10)})`)
    .join("\n");

  if (target === "SR") {
    if (!hasKie()) return { error: "Soundness Roots posts with images need KIE_API_KEY in Vercel." };
    const srRecent = all
      .filter((d) => d.target === "SR")
      .slice(0, 60)
      .map((d) => `- ${d.title} (${d.createdAt.slice(0, 10)}, layout ${d.layout.split(" ")[0]})`)
      .join("\n");
    const intro = `Today is ${new Date().toISOString().slice(0, 10)}.

Recent Soundness Roots posts made in this app (newest first; avoid repeats and rotate layouts):
${srRecent || "(none yet)"}

${note ? `The owner's note: ${note}\n\n` : ""}The viral source post text:
"""
${source.text.slice(0, 4000)}
"""
${source.image ? "Its image is attached: read any text in it too." : "No image."}`;
    const extra: Part[] = [];
    if (source.image) {
      const img = await imageBytes(source.image);
      if (img) extra.push({ type: "image", data: img.data, mediaType: img.type });
    }
    try {
      const draft = await writeSrDraft({ intro, parts: extra, source });
      const fresh = await getDrafts(pageId);
      await writeJson(file(pageId), [draft, ...fresh].slice(0, KEEP));
      return { draft };
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  }

  const parts: Part[] = [
    {
      type: "text",
      text: `${RULES}

Write the post for: ${target} (${TARGETS[target]}). Today is ${new Date().toISOString().slice(0, 10)}.

Recent posts already made for ${target}:
${recent || "(none yet)"}

${note ? `The owner's note: ${note}\n\n` : ""}The viral source post text:
"""
${source.text.slice(0, 4000)}
"""
${source.image ? "Its image is attached: read any text in it too." : "No image."}`,
    },
  ];
  if (source.image) {
    const img = await imageBytes(source.image);
    if (img) parts.push({ type: "image", data: img.data, mediaType: img.type });
  }

  try {
    // Kie.ai bills in its own credits, so its cost isn't counted here.
    // Posts are written with Opus 5.5 at medium effort.
    const { data, costUsd, model } = hasKie()
      ? { ...(await kieJson({ schema, parts, maxTokens: 16000 })), costUsd: 0 }
      : { ...(await askJson({ model: POST_MODEL, effort: "medium", schema, parts, maxTokens: 16000 })), model: POST_MODEL };
    const draft: PostDraft = { ...data, subheadline: data.subheadline || undefined, closing: data.closing || undefined, spacing: data.spacing || undefined, similarTo: data.similarTo || undefined, id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, target, source, costUsd, model, createdAt: new Date().toISOString() };
    await addSpend([{ kind: "ai", usd: costUsd, note: `post for ${target}` }]);
    const fresh = await getDrafts(pageId);
    await writeJson(file(pageId), [draft, ...fresh].slice(0, KEEP));
    return { draft };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

async function imageBytes(url: string): Promise<{ data: Uint8Array; type: string } | null> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
    const type = r.headers.get("content-type") ?? "";
    if (!r.ok || !/^image\/(jpeg|png|gif|webp)/.test(type)) return null;
    const buf = new Uint8Array(await r.arrayBuffer());
    return buf.byteLength > 3_500_000 ? null : { data: buf, type: type.split(";")[0] };
  } catch {
    return null;
  }
}

