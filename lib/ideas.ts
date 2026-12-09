import { generateText, Output } from "ai";
import { z } from "zod";
import type { Idea, Item, OwnPostStat, PageAnalysis, PageConfig, Reasoning } from "./types";

const ideaSchema = z.object({
  ideas: z.array(
    z.object({
      title: z.string().describe("Short internal name for the idea, 3-8 words"),
      caption: z.string().describe("The ready-to-post Facebook caption, in the page's own voice"),
      imageIdea: z.string().describe("What the image should show, concrete enough to find or make it"),
      whyItWorks: z.string().describe("One sentence: which numbers make this likely to be shared"),
      sourceRefs: z.array(z.number()).describe("Numbers of the inspiration posts used, from the list"),
    }),
  ),
  searchPhrases: z
    .array(z.string())
    .describe("3-4 short search phrases (2-4 words) to find more posts like the page's viral posts"),
});

export interface WriteResult {
  ideas: Omit<Idea, "id" | "createdAt" | "status">[];
  searchPhrases: string[];
  costUsd: number;
}

export function costOf(result: { usage?: { inputTokens?: number; outputTokens?: number }; providerMetadata?: unknown }): number {
  const gw = (result.providerMetadata as { gateway?: { cost?: string | number } } | undefined)?.gateway;
  if (gw?.cost !== undefined && !isNaN(Number(gw.cost))) return Number(gw.cost);
  const inRate = Number(process.env.AI_INPUT_USD_PER_M || 4);
  const outRate = Number(process.env.AI_OUTPUT_USD_PER_M || 20);
  return ((result.usage?.inputTokens || 0) * inRate + (result.usage?.outputTokens || 0) * outRate) / 1e6;
}

/** Writes one batch of ideas. Called in batches so long outputs stay reliable. */
export async function writeIdeas(args: {
  model: string;
  reasoning: Reasoning;
  page: PageConfig;
  count: number;
  candidates: Item[];
  own: OwnPostStat[];
  avoid: string[];
  analysis?: PageAnalysis;
}): Promise<WriteResult> {
  const { page, candidates, own } = args;
  const viral = own.filter((p) => p.viral).slice(0, 8);
  const styleSamples = (viral.length ? viral : own.slice(0, 8)).filter((p) => p.text).slice(0, 8);

  const list = candidates
    .map((c, n) => `[${n}] ${c.platform} · ${c.why}\n${c.text.slice(0, 280) || "(image only)"}`)
    .join("\n\n");

  const prompt = `You write content ideas for the Facebook page "${page.name}". The page posts about ${page.postsPerDay} single images a day.
${page.voiceNotes ? `About the page and its voice: ${page.voiceNotes}\n` : ""}
${args.analysis ? `What the analysis of the page's own posts found:
${args.analysis.summary}
Goes viral: ${args.analysis.whatGoesViral.join("; ")}
Works: ${args.analysis.whatWorks.join("; ")}
Avoid (flops): ${args.analysis.whatFlops.join("; ")}
Best content types by shares: ${args.analysis.byType.slice(0, 4).map((g) => `${g.name} (${g.lift}×)`).join(", ")}
` : ""}
The page's own best posts, ranked by share ratio (shares ÷ (likes + comments)). Match this voice and these topics:
${styleSamples.map((p) => `- (${p.shares} shares, ratio ${p.shareRatio}) ${p.text.slice(0, 240)}`).join("\n") || "- (no own posts analyzed yet)"}

Inspiration posts found today, ranked by engagement numbers (highest first):
${list}

Write ${args.count} NEW image post ideas for this page.
Rules:
- Each idea must be in the page's own words: never copy a source caption, rewrite the angle from scratch.
- Favor what gets SHARED on Facebook: relatable, emotional, useful, funny, "tag someone", "this is so true".
- Every idea must be clearly different from the others and from this list of earlier ideas:
${args.avoid.slice(-150).map((t) => `  • ${t}`).join("\n") || "  (none yet)"}
- Captions: short (1-3 lines), natural, no hashtags spam (max 2), no emojis overload.
- imageIdea: describe the single image (photo / quote card / meme layout) concretely.
- sourceRefs: the [numbers] of the inspiration posts you built on.`;

  const result = await generateText({
    model: args.model,
    reasoning: args.reasoning,
    output: Output.object({ schema: ideaSchema }),
    prompt,
    maxOutputTokens: 32000,
  });
  const out = result.output;
  return {
    ideas: out.ideas.map((i) => {
      const refs = i.sourceRefs.map((n) => candidates[n]).filter(Boolean);
      return {
        title: i.title,
        caption: i.caption,
        imageIdea: i.imageIdea,
        whyItWorks: i.whyItWorks,
        score: refs.length ? Math.max(...refs.map((r) => r.score ?? 0)) : 0,
        sources: refs.slice(0, 3).map((r) => ({
          platform: r.platform,
          url: r.url,
          author: r.author,
          why: r.why ?? "",
          image: r.image,
        })),
      };
    }),
    searchPhrases: out.searchPhrases.slice(0, 4),
    costUsd: costOf(result),
  };
}
