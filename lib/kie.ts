import { z } from "zod";
import type { Part } from "./llm";

/**
 * Claude through Kie.ai (Anthropic-style Messages API, paid in Kie credits).
 * Used instead of a direct Anthropic key when KIE_API_KEY is set.
 */
const URLS = ["https://api.kie.ai/claude/v1/messages", "https://api.kie.ai/api/v1/claude/v1/messages"];
// Opus 5.5 first (Kie may spell it either way); older Opus only if Kie doesn't offer it.
const MODELS = (process.env.KIE_MODEL || "claude-opus-5-5,claude-opus-5.5,claude-opus-4-7").split(",").map((s) => s.trim()).filter(Boolean);
const EFFORT = process.env.KIE_EFFORT || "medium";

export const hasKie = () => !!process.env.KIE_API_KEY;

type Obj = Record<string, unknown>;

/** Pulls the answer text out of whatever shape Kie returns (Anthropic, wrapped, or OpenAI style). */
function answerText(j: Obj): string {
  const pick = (o: Obj | undefined): string | undefined => {
    if (!o) return;
    if (Array.isArray(o.content)) return (o.content as Obj[]).map((b) => (b.type === "text" ? String(b.text ?? "") : "")).join("");
    const ch = (o.choices as Obj[] | undefined)?.[0]?.message as Obj | undefined;
    if (ch && typeof ch.content === "string") return ch.content;
  };
  return pick(j) ?? pick(j.data as Obj) ?? "";
}

/** The first {...} block in the text, parsed. */
function firstJson(text: string): unknown {
  const t = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  const a = t.indexOf("{");
  const b = t.lastIndexOf("}");
  if (a < 0 || b <= a) throw new Error("The AI didn't return JSON");
  return JSON.parse(t.slice(a, b + 1));
}

export async function kieJson<S extends z.ZodType>(args: { schema: S; parts: Part[]; maxTokens?: number }): Promise<{ data: z.infer<S>; model: string }> {
  const content = args.parts.map((p) =>
    p.type === "text"
      ? { type: "text", text: p.text }
      : { type: "image", source: { type: "base64", media_type: p.mediaType, data: Buffer.from(p.data).toString("base64") } },
  );
  content.push({
    type: "text",
    text: `Reply with ONLY one JSON object (no markdown, no text around it) that matches this JSON schema:\n${JSON.stringify(z.toJSONSchema(args.schema))}`,
  });

  let lastErr = "Kie.ai didn't answer";
  for (const model of MODELS) {
    for (const url of URLS) {
      let res: Response;
      const body = { model, max_tokens: args.maxTokens ?? 16000, stream: false, output_config: { effort: EFFORT }, messages: [{ role: "user", content }] };
      const send = (b: object) =>
        fetch(url, {
          method: "POST",
          headers: { Authorization: `Bearer ${process.env.KIE_API_KEY}`, "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify(b),
          signal: AbortSignal.timeout(240_000),
        });
      try {
        res = await send(body);
        // If Kie doesn't pass the effort setting through, ask again without it.
        if (res.status === 400) {
          const peek = await res.clone().text();
          if (/output_config|effort|unknown|extra/i.test(peek)) {
            const { output_config: _drop, ...plain } = body;
            void _drop;
            res = await send(plain);
          }
        }
      } catch (e) {
        lastErr = e instanceof Error ? e.message : String(e);
        continue;
      }
      const raw = await res.text();
      let j: Obj = {};
      try {
        j = JSON.parse(raw) as Obj;
      } catch {
        lastErr = `Kie.ai ${res.status}: ${raw.slice(0, 200)}`;
        if (res.status === 404) continue;
        break;
      }
      const code = typeof j.code === "number" ? j.code : res.status;
      if (res.status === 401 || code === 401) throw new Error("Kie.ai refused the key (401): check KIE_API_KEY in Vercel");
      if (res.status === 402 || code === 402) throw new Error("Kie.ai: not enough credits. Top up at kie.ai");
      if (res.status === 404 || code === 404) {
        lastErr = `Kie.ai 404 at ${url}`;
        continue; // try the other URL
      }
      if (!res.ok || (code !== 200 && code >= 400)) {
        lastErr = `Kie.ai ${code}: ${String(j.msg ?? (j.error as Obj | undefined)?.message ?? raw.slice(0, 200))}`;
        break; // try the next model
      }
      const text = answerText(j);
      if (!text) {
        lastErr = `Kie.ai returned no text (${raw.slice(0, 150)})`;
        break;
      }
      return { data: args.schema.parse(firstJson(text)), model };
    }
  }
  throw new Error(lastErr);
}
