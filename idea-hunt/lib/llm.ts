import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";

/** $ per million tokens (input, output). */
const PRICES: Record<string, [number, number]> = {
  "claude-opus-5-5": [4, 20],
  "claude-sonnet-5-5": [2, 10],
  "claude-haiku-5-5": [0.1, 0.5],
};

export const MODEL = (process.env.CLAUDE_MODEL || "claude-sonnet-5-5").trim();

/** One Claude call (direct to Anthropic) that returns JSON matching `schema`. */
export async function askJson<S extends z.ZodType>(schema: S, prompt: string, maxTokens = 24000): Promise<{ data: z.infer<S>; costUsd: number }> {
  if (!process.env.ANTHROPIC_API_KEY)
    throw new Error("ANTHROPIC_API_KEY is missing: add your Anthropic API key in Vercel → Project → Settings → Environment Variables, then redeploy");
  const client = new Anthropic();
  const msg = await client.beta.messages
    .stream({
      model: MODEL,
      max_tokens: maxTokens,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: zodOutputFormat(schema) },
      messages: [{ role: "user", content: prompt }],
    })
    .finalMessage();
  const [inRate, outRate] = PRICES[MODEL] ?? PRICES["claude-sonnet-5-5"];
  const u = msg.usage;
  const inTok = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) * 1.25 + (u.cache_read_input_tokens ?? 0) * 0.1;
  const costUsd = (inTok * inRate + (u.output_tokens ?? 0) * outRate) / 1e6;
  if (msg.stop_reason === "refusal") throw new Error("Claude declined this request");
  if (msg.stop_reason === "max_tokens") throw new Error("Claude's answer was cut off (too long)");
  const text = msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  return { data: schema.parse(JSON.parse(text)), costUsd };
}
