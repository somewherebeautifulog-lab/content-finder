import type { Hunt } from "./types";

const POSTS = 60;
const COMMENTS = 15;

const clean = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s).replace(/\n{3,}/g, "\n\n").trim();

/**
 * Everything a hunt found, as plain text with labels (R3 = post 3, C3.2 = its comment 2,
 * V1.4 = review 4 of app 1), so it can be pasted or sent to Claude in a chat for analysis.
 */
export function exportText(h: Hunt): string {
  const out: string[] = [];
  out.push(`IDEA HUNT: "${h.topic}"`);
  out.push(`Collected ${h.createdAt.slice(0, 10)}${h.subreddits.length ? ` · subreddits: ${h.subreddits.join(", ")}` : ""}`);
  out.push("");
  out.push("FOR CLAUDE: Find app and SaaS ideas in the sources below. Group them into problems and count how many DIFFERENT people");
  out.push("describe each one (3+ people = worth building). For each problem give: who has it, 2-4 exact quotes with their labels,");
  out.push("apps people tried and why they fail, the ONE feature to build first, a pricing idea, and the words people use");
  out.push("(for a store listing). Use only what is in the sources.");
  out.push("");
  if (h.posts.length) {
    out.push(`==================== REDDIT: ${Math.min(POSTS, h.posts.length)} posts from the last 12 months ====================`);
    h.posts.slice(0, POSTS).forEach((p, i) => {
      out.push("");
      out.push(`[R${i + 1}] r/${p.subreddit} · ${p.score} upvotes · ${p.comments} comments · ${p.createdAt.slice(0, 10)} · u/${p.author}`);
      out.push(`${p.title}`);
      out.push(p.url);
      if (p.body) out.push(clean(p.body, 1500));
      (p.topComments ?? []).slice(0, COMMENTS).forEach((c, j) => {
        out.push(`   [C${i + 1}.${j + 1}] u/${c.author} (${c.score} upvotes): ${clean(c.body, 600).replace(/\n+/g, " ")}`);
      });
    });
  }
  h.apps.forEach((a, i) => {
    out.push("");
    out.push(`==================== APP A${i + 1}: ${a.name} ====================`);
    out.push(`${a.store === "apple" ? "App Store" : "Google Play"} · ${a.rating}★ · ${a.ratingCount ? `${a.ratingCount.toLocaleString("en-US")} ratings` : `${a.downloads ?? "?"} downloads`} · ${a.developer}`);
    out.push(a.url);
    out.push(`${a.reviews.length} reviews with 1-3 stars:`);
    a.reviews.forEach((v, j) => {
      out.push(`   [V${i + 1}.${j + 1}] ${v.rating}★ ${v.date.includes("T") ? v.date.slice(0, 10) : v.date} ${v.title ? `${v.title}: ` : ""}${clean(v.text, 700).replace(/\n+/g, " ")}`);
    });
  });
  return out.join("\n");
}
