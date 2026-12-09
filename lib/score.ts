import type { Item, OwnPostStat, Platform } from "./types";

const fmt = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : `${Math.round(n)}`);

function median(xs: number[]): number {
  const s = xs.filter((x) => x > 0).sort((a, b) => a - b);
  if (!s.length) return 1;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * The single number that matters most on each platform.
 * Facebook: shares (what spreads a post). Pinterest: saves. X: reposts weighted over likes.
 */
function signal(i: Item): { value: number; label: string } {
  switch (i.platform) {
    case "facebook":
      return { value: i.shares * 3 + i.comments + i.likes * 0.2, label: `${fmt(i.shares)} shares · ${fmt(i.likes)} likes` };
    case "pinterest":
      return { value: i.saves + i.comments * 3, label: `${fmt(i.saves)} saves` };
    case "instagram":
      return { value: i.likes + i.comments * 3 + i.views * 0.02, label: `${fmt(i.likes)} likes · ${fmt(i.comments)} comments` };
    case "reddit":
      return { value: i.likes + i.comments * 2, label: `${fmt(i.likes)} upvotes · ${fmt(i.comments)} comments` };
    case "x":
      return { value: i.shares * 3 + i.likes + i.saves * 2, label: `${fmt(i.shares)} reposts · ${fmt(i.likes)} likes` };
  }
}

/**
 * Ranks items from every platform on one scale: each item's signal divided by the
 * median signal of its platform in today's batch (so 5× = five times a typical post there),
 * log-scaled, with a small boost for Facebook posts with a high share ratio and for recent posts.
 */
export function rankItems(items: Item[]): Item[] {
  const byPlatform = new Map<Platform, number>();
  for (const p of ["facebook", "instagram", "pinterest", "reddit", "x"] as Platform[]) {
    byPlatform.set(p, median(items.filter((i) => i.platform === p).map((i) => signal(i).value)));
  }
  const now = Date.now();
  for (const i of items) {
    const sig = signal(i);
    const rel = sig.value / (byPlatform.get(i.platform) || 1);
    let score = Math.log2(1 + rel);
    if (i.platform === "facebook") {
      const ratio = i.shares / Math.max(1, i.likes + i.comments);
      if (ratio > 0.2) score += 0.5;
    }
    if (i.postedAt) {
      const days = (now - Date.parse(i.postedAt)) / 864e5;
      if (days < 14) score += 0.3;
      else if (days > 180) score -= 0.3;
    }
    i.score = Math.round(score * 100) / 100;
    i.why = `${sig.label} · ${rel.toFixed(1)}× typical ${i.platform}`;
  }
  return [...items].sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
}

/**
 * Own-page analysis: share ratio = shares / (likes + comments).
 * A post is "viral" when its shares are at least 2× the page median AND its share ratio is
 * in the top quarter of the page's posts.
 */
export function analyzeOwn(items: Item[]): OwnPostStat[] {
  const stats = items.map((i) => ({
    id: i.id,
    url: i.url,
    text: i.text,
    image: i.image,
    mediaType: i.mediaType,
    postedAt: i.postedAt,
    likes: i.likes,
    comments: i.comments,
    shares: i.shares,
    shareRatio: Math.round((i.shares / Math.max(1, i.likes + i.comments)) * 1000) / 1000,
    viral: false,
  }));
  const medShares = median(stats.map((s) => s.shares));
  const ratios = stats.map((s) => s.shareRatio).sort((a, b) => b - a);
  const topQuarter = ratios[Math.max(0, Math.floor(ratios.length / 4) - 1)] ?? Infinity;
  for (const s of stats) s.viral = s.shares >= 2 * medShares && s.shareRatio >= topQuarter && s.shares > 0;
  return stats.sort((a, b) => b.shareRatio - a.shareRatio);
}
