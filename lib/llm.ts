import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";
import type { Reasoning } from "./types";

/** $ per million tokens (input, output), Anthropic first-party prices. */
const PRICES: Record<string, [number, number]> = {
  "claude-opus-5-5": [4, 20],
  "claude-sonnet-5-5": [2, 10],
  "claude-haiku-5-5": [0.1, 0.5],
  "claude-fable-5-2": [8, 40],
};

/** Accepts "claude-opus-5-5" as well as the older "anthropic/claude-opus-5.5" form. */
export function modelId(m: string): string {
  return m.trim().replace(/^anthropic\//, "").replace(/(\d)\.(\d)/g, "$1-$2");
}

let client: Anthropic | null = null;
function anthropic(): Anthropic {
  if (!process.env.ANTHROPIC_API_KEY)
    throw new Error("ANTHROPIC_API_KEY is missing: add your Anthropic API key in Vercel → Project → Settings → Environment Variables, then redeploy");
  return (client ??= new Anthropic());
}

export type Part = { type: "text"; text: string } | { type: "image"; data: Uint8Array; mediaType: string };

/**
 * One Claude call (direct to Anthropic) that returns JSON matching `schema`.
 * Streams so long outputs don't hit HTTP timeouts; falls back to another model on a safety refusal.
 */
export async function askJson<S extends z.ZodType>(args: {
  model: string;
  effort: Reasoning;
  schema: S;
  parts: Part[];
  maxTokens?: number;
}): Promise<{ data: z.infer<S>; costUsd: number }> {
  const model = modelId(args.model);
  const content: Anthropic.Beta.BetaContentBlockParam[] = args.parts.map((p) =>
    p.type === "text"
      ? { type: "text", text: p.text }
      : {
          type: "image",
          source: {
            type: "base64",
            media_type: p.mediaType as "image/jpeg" | "image/png" | "image/gif" | "image/webp",
            data: Buffer.from(p.data).toString("base64"),
          },
        },
  );
  const msg = await anthropic()
    .beta.messages.stream({
      model,
      max_tokens: args.maxTokens ?? 32000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: args.effort, format: zodOutputFormat(args.schema) },
      messages: [{ role: "user", content }],
    })
    .finalMessage();

  const [inRate, outRate] = PRICES[model] ?? PRICES["claude-opus-5-5"];
  const u = msg.usage;
  const inTok = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) * 1.25 + (u.cache_read_input_tokens ?? 0) * 0.1;
  const costUsd = (inTok * inRate + (u.output_tokens ?? 0) * outRate) / 1e6;

  if (msg.stop_reason === "refusal") throw new Error("Claude declined this request");
  if (msg.stop_reason === "max_tokens") throw new Error("The answer was cut off (too long)");
  const text = msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  return { data: args.schema.parse(JSON.parse(text)), costUsd };
}
