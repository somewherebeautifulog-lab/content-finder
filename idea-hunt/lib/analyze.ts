import { z } from "zod";
import { askJson } from "./llm";
import type { Hunt, Problem, SourceRef } from "./types";

const MAX_POSTS = 45;
const MAX_COMMENTS = 12;

const schema = z.object({
  summary: z.string().describe("3-4 sentences: what people in this topic struggle with most, in plain words"),
  problems: z
    .array(
      z.object({
        title: z.string().describe("The problem in a few plain words, e.g. 'Not knowing what is safe to spend after bills'"),
        who: z.string().describe("Who has it, e.g. 'people paid every two weeks who pay bills by card'"),
        description: z.string().describe("2-3 sentences describing the problem and the situation it happens in"),
        refs: z.array(z.string()).describe("EVERY label (R3, C3.2, V1.4…) of a post, comment or review that describes this same problem. Include all of them, not just examples."),
        quotes: z
          .array(z.object({ text: z.string().describe("Exact words copied from the source, at most 30 words"), ref: z.string().describe("Label of the source") }))
          .describe("2-4 of the strongest quotes, exact words"),
        existingApps: z.array(z.string()).describe("Apps or tools people mention trying for this (from the text only), empty if none"),
        whyTheyFail: z.string().describe("Why existing apps or workarounds don't solve it, from what people say"),
        idea: z.object({
          name: z.string().describe("Short working name for a product"),
          type: z.enum(["mobile app", "SaaS", "browser extension", "desktop app", "other"]),
          pitch: z.string().describe("One sentence: what it does for whom"),
          v1: z.string().describe("The ONE feature to build first that fixes the core complaint"),
          pricing: z.string().describe("How it could charge, judged from what people say they pay or would pay"),
        }),
        listingWords: z.array(z.string()).describe("3-6 short phrases in the users' own words, for an app store subtitle or landing page"),
        score: z.number().int().min(1).max(10).describe("Opportunity: how many people, how painful, willingness to pay, how weak current solutions are"),
        scoreReason: z.string().describe("One sentence explaining the score"),
      }),
    )
    .describe("6-12 distinct problems, strongest first. Merge duplicates. Only real problems someone could build a product for; skip pure advice questions and complaints about prices or one company's customer service."),
});

/** Labels every source so Claude can cite it and we can count distinct people. */
function corpus(h: Hunt): { text: string; refs: Map<string, SourceRef> } {
  const refs = new Map<string, SourceRef>();
  const lines: string[] = [];
  h.posts.slice(0, MAX_POSTS).forEach((p, i) => {
    const r = `R${i + 1}`;
    refs.set(r, { ref: r, kind: "post", author: `u/${p.author}`, url: p.url, label: `r/${p.subreddit}: ${p.title}` });
    lines.push(`[${r}] r/${p.subreddit} · ${p.score} upvotes · ${p.comments} comments · ${p.createdAt.slice(0, 10)}\nTitle: ${p.title}\n${p.body.slice(0, 1200)}`);
    (p.topComments ?? []).slice(0, MAX_COMMENTS).forEach((c, j) => {
      const cr = `C${i + 1}.${j + 1}`;
      refs.set(cr, { ref: cr, kind: "comment", author: `u/${c.author}`, url: c.url, label: `Comment on “${p.title}”` });
      lines.push(`  [${cr}] (${c.score} upvotes) ${c.body.slice(0, 450)}`);
    });
  });
  h.apps.forEach((a, i) => {
    if (!a.reviews.length) return;
    lines.push(`\n=== App A${i + 1}: ${a.name} (${a.store === "apple" ? "App Store" : "Google Play"}, ${a.rating}★, ${a.ratingCount ? `${a.ratingCount} ratings` : a.downloads ?? ""}) — its 1-3 star reviews ===`);
    a.reviews.forEach((v, j) => {
      const vr = `V${i + 1}.${j + 1}`;
      refs.set(vr, { ref: vr, kind: "review", author: `${a.store}:${v.author || vr}`, url: a.url, label: `${v.rating}★ review of ${a.name}` });
      lines.push(`[${vr}] ${v.rating}★ ${v.title ? `${v.title}: ` : ""}${v.text.slice(0, 500)}`);
    });
  });
  return { text: lines.join("\n"), refs };
}

export async function analyze(h: Hunt): Promise<{ summary: string; problems: Problem[]; costUsd: number }> {
  const { text, refs } = corpus(h);
  if (!refs.size) throw new Error("Nothing to analyze yet: no Reddit posts or app reviews were found");
  const prompt = `You help an indie developer find app and SaaS ideas worth building. Topic: "${h.topic}".

Below are Reddit posts from the last 12 months (with their top comments) and 1-3 star reviews of the most used apps in this topic. Each source has a label in brackets.

Find the problems people describe again and again. A problem is worth building for when many DIFFERENT people describe it, it hurts (they waste time or money, or feel stuck), they already pay for or try tools, and current apps fail at it. A missing feature that shows up in reviews of several apps is a strong signal.

Rules:
- Use only what is in the sources. Never invent quotes, apps or numbers.
- In "refs", list every label that describes the same problem, so the people can be counted.
- Quotes must be exact words from the source with its label.

SOURCES
${text}`;
  const { data, costUsd } = await askJson(schema, prompt);

  const problems: Problem[] = data.problems.map((p) => {
    const found = [...new Set(p.refs.map((r) => r.trim().replace(/^\[|\]$/g, "")))].map((r) => refs.get(r)).filter((x): x is SourceRef => !!x);
    const people = new Set(found.map((r) => r.author.toLowerCase())).size;
    return {
      title: p.title,
      who: p.who,
      description: p.description,
      people,
      refs: found,
      quotes: p.quotes.map((q) => ({ text: q.text, source: refs.get(q.ref.trim().replace(/^\[|\]$/g, "")) })),
      existingApps: p.existingApps,
      whyTheyFail: p.whyTheyFail,
      idea: p.idea,
      listingWords: p.listingWords,
      score: p.score,
      scoreReason: p.scoreReason,
    };
  });
  problems.sort((a, b) => Number(b.people >= 3) - Number(a.people >= 3) || b.score - a.score || b.people - a.people);
  return { summary: data.summary, problems, costUsd };
}
