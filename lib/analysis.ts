import { generateText, Output, type ModelMessage } from "ai";
import { z } from "zod";
import { costOf } from "./ideas";
import type { GroupStat, OwnPostStat, PageAnalysis, PageConfig, Reasoning } from "./types";

const schema = z.object({
  posts: z
    .array(
      z.object({
        n: z.number().describe("The post number from the list"),
        contentType: z
          .string()
          .describe("Short reusable label for the kind of post, e.g. quote card, meme, photo, tip, question, story, news, product. Use at most 8 different labels in total."),
        topic: z.string().describe("Short reusable topic label, 1-3 words. Use at most 10 different topics in total."),
        format: z.string().describe("Short reusable label for the visual format, e.g. text on image, plain photo, collage, screenshot, video, link"),
      }),
    )
    .describe("One entry for every post in the list"),
  summary: z.string().describe("3-5 sentences: what this page is about and what its audience responds to"),
  whatGoesViral: z.array(z.string()).describe("4-8 concrete patterns behind the posts with the most shares and the highest share ratio"),
  whatWorks: z.array(z.string()).describe("3-6 patterns that do steadily well"),
  whatFlops: z.array(z.string()).describe("3-6 patterns that get few shares, to avoid"),
  suggestedKeywords: z.array(z.string()).describe("8-12 short search keywords (1-3 words) to find similar viral content on other pages and platforms"),
  searchPhrases: z.array(z.string()).describe("4 search phrases (2-4 words) that describe the page's viral posts most precisely"),
});

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function groupBy(posts: OwnPostStat[], key: (p: OwnPostStat) => string | undefined): GroupStat[] {
  const pageAvg = avg(posts.map((p) => p.shares)) || 1;
  const groups = new Map<string, OwnPostStat[]>();
  for (const p of posts) {
    const k = key(p)?.trim().toLowerCase();
    if (!k) continue;
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  return [...groups.entries()]
    .map(([name, ps]) => ({
      name,
      posts: ps.length,
      avgShares: round(avg(ps.map((p) => p.shares)), 1),
      avgShareRatio: round(avg(ps.map((p) => p.shareRatio)), 3),
      viral: ps.filter((p) => p.viral).length,
      lift: round(avg(ps.map((p) => p.shares)) / pageAvg),
    }))
    .sort((a, b) => b.lift - a.lift);
}

/** Downloads a post image so the model can see it (Facebook image links often can't be fetched by the model provider). */
async function imageBytes(url: string): Promise<{ data: Uint8Array; type: string } | null> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(6000) });
    const type = r.headers.get("content-type") ?? "";
    if (!r.ok || !type.startsWith("image/")) return null;
    const buf = new Uint8Array(await r.arrayBuffer());
    return buf.byteLength > 3_500_000 ? null : { data: buf, type: type.split(";")[0] };
  } catch {
    return null;
  }
}

/**
 * Detailed analysis of the page's own posts: the AI labels every post (type, topic, format)
 * and explains what goes viral; the numbers per group are computed here from real shares.
 */
export async function analyzePage(args: {
  model: string;
  reasoning: Reasoning;
  page: PageConfig;
  posts: OwnPostStat[];
}): Promise<{ analysis: PageAnalysis; posts: OwnPostStat[] }> {
  const { page } = args;
  const posts = [...args.posts].sort((a, b) => b.shares - a.shares);
  const medianShares = [...posts.map((p) => p.shares)].sort((a, b) => a - b)[Math.floor(posts.length / 2)] ?? 0;

  const list = posts
    .map(
      (p, n) =>
        `[${n}] ${p.shares} shares · ${p.likes} likes · ${p.comments} comments · share ratio ${p.shareRatio}${p.viral ? " · VIRAL" : ""}${p.mediaType ? ` · ${p.mediaType}` : ""}${p.postedAt ? ` · ${WEEKDAYS[new Date(p.postedAt).getUTCDay()]}` : ""}\n${(p.text || "(no caption)").slice(0, 400)}`,
    )
    .join("\n\n");

  const intro = `You analyze the Facebook page "${page.name}" (${page.url}) for its owner. They post about ${page.postsPerDay} images a day.
${page.voiceNotes ? `Owner's notes: ${page.voiceNotes}\n` : ""}
Below are the page's latest ${posts.length} public posts, sorted by shares (most first).
Share ratio = shares ÷ (likes + comments): it shows how much people pass a post on, the best sign of viral content.
VIRAL = at least 2× the page's median shares (${medianShares}) and a top-quarter share ratio.

${list}

Label every post, then explain concretely what type of content works on this page and what goes viral, using the numbers.
Be specific (e.g. "nostalgic 90s photos with a one-line question" rather than "engaging content").`;

  // Show the model the 12 most shared and the 6 least shared images, so it can judge the visuals too.
  const picks = [...posts.slice(0, 12), ...posts.slice(-6)].filter((p, i, a) => p.image && a.findIndex((q) => q.id === p.id) === i);
  const imgs = (await Promise.all(picks.map(async (p) => ({ p, img: await imageBytes(p.image!) })))).filter((x) => x.img);
  const content: Extract<ModelMessage, { role: "user" }>["content"] = [{ type: "text", text: intro }];
  for (const { p, img } of imgs) {
    content.push({ type: "text", text: `Image of post [${posts.indexOf(p)}]:` });
    content.push({ type: "file", mediaType: img!.type, data: { type: "data", data: img!.data } });
  }

  const call = (withImages: boolean) =>
    generateText({
      model: args.model,
      reasoning: args.reasoning,
      output: Output.object({ schema }),
      messages: [{ role: "user", content: withImages ? content : intro }],
      maxOutputTokens: 32000,
    });
  let result;
  try {
    result = await call(imgs.length > 0);
  } catch (e) {
    if (!imgs.length) throw e;
    result = await call(false);
  }
  const out = result.output;

  const labeled = posts.map((p, n) => {
    const l = out.posts.find((x) => x.n === n);
    return l ? { ...p, contentType: l.contentType, topic: l.topic, format: l.format } : p;
  });

  const analysis: PageAnalysis = {
    at: new Date().toISOString(),
    postsAnalyzed: posts.length,
    medianShares,
    avgShareRatio: round(avg(posts.map((p) => p.shareRatio)), 3),
    summary: out.summary,
    whatGoesViral: out.whatGoesViral,
    whatWorks: out.whatWorks,
    whatFlops: out.whatFlops,
    byType: groupBy(labeled, (p) => p.contentType),
    byTopic: groupBy(labeled, (p) => p.topic),
    byFormat: groupBy(labeled, (p) => p.format),
    byWeekday: groupBy(labeled, (p) => (p.postedAt ? WEEKDAYS[new Date(p.postedAt).getUTCDay()] : undefined)),
    suggestedKeywords: out.suggestedKeywords.slice(0, 12),
    searchPhrases: out.searchPhrases.slice(0, 4),
    costUsd: costOf(result),
  };
  return { analysis, posts: labeled.sort((a, b) => b.shareRatio - a.shareRatio) };
}
