import Link from "next/link";
import { AGE_BY_FOUND, NICHES, PLATFORM_NAMES, PLATFORMS, nicheBySlug, type Platform } from "@/lib/niches";
import { getFeed, type FeedItem } from "@/lib/store";

export const dynamic = "force-dynamic";

type SP = { n?: string; p?: string; t?: string };

const fmt = (x: number) => (x >= 1e6 ? `${(x / 1e6).toFixed(1)}M` : x >= 1e4 ? `${Math.round(x / 1e3)}K` : x >= 1e3 ? `${(x / 1e3).toFixed(1)}K` : String(Math.round(x)));
function ago(iso?: string) {
  if (!iso) return "";
  const h = (Date.now() - Date.parse(iso)) / 36e5;
  if (h < 1) return "under 1 hour ago";
  if (h < 24) return `${Math.round(h)} hours ago`;
  const d = Math.round(h / 24);
  if (d > 60) return `posted ${new Date(iso).toLocaleDateString("en-US", { month: "short", year: "numeric" })}`;
  return d === 1 ? "1 day ago" : `${d} days ago`;
}
function grade(t?: number) {
  if (!t) return "";
  return t >= 10 ? "A+" : t >= 4 ? "A" : t >= 2 ? "B" : "";
}
const rankKey = (i: FeedItem) => (i.platform === "facebook" ? (i.times ?? 0) * 1e6 + i.score : i.score);

/** Mixes platforms: the best of each, then the second best of each, and so on. */
function mix(items: FeedItem[]): FeedItem[] {
  const by = PLATFORMS.map((p) => items.filter((i) => i.platform === p).sort((a, b) => rankKey(b) - rankKey(a)));
  const out: FeedItem[] = [];
  for (let k = 0; by.some((xs) => xs[k]); k++) for (const xs of by) if (xs[k]) out.push(xs[k]);
  return out;
}

function stats(i: FeedItem) {
  const parts: string[] = [];
  if (i.platform === "pinterest") {
    if (i.shares) parts.push(`${fmt(i.shares)} saves`);
    if (i.likes) parts.push(`${fmt(i.likes)} likes`);
  } else if (i.platform === "reddit") {
    parts.push(`${fmt(i.likes)} upvotes`, `${fmt(i.comments)} comments`);
  } else {
    parts.push(`${fmt(i.likes)} ${i.platform === "facebook" ? "reactions" : "likes"}`, `${fmt(i.comments)} comments`);
    if (i.shares) parts.push(`${fmt(i.shares)} ${i.platform === "x" ? "reposts" : "shares"}`);
  }
  if (i.views) parts.push(`${fmt(i.views)} views`);
  return parts.join(" · ");
}

function Card({ i }: { i: FeedItem }) {
  const g = grade(i.times);
  return (
    <article className="card">
      {i.image && (
        <a href={i.url} target="_blank" rel="noreferrer noopener" className="thumb">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={i.image} alt="" loading="lazy" referrerPolicy="no-referrer" />
          {i.video && <span className="play">▶</span>}
        </a>
      )}
      <div className="body">
        <div className="meta">
          <span className={`plat ${i.platform}`}>{PLATFORM_NAMES[i.platform]}</span>
          {i.times ? <span className={`grade g${g || "C"}`}>{g ? `${g} · ` : ""}×{i.times} its usual</span> : null}
        </div>
        <p className="text">{i.text.replace(/\s*https:\/\/t\.co\/\S+/g, "").trim() || "(no text)"}</p>
        <p className="who">
          {i.authorUrl ? (
            <a href={i.authorUrl} target="_blank" rel="noreferrer noopener">{i.author || "Open"}</a>
          ) : (
            i.author
          )}
          {i.postedAt && i.platform !== "pinterest" ? ` · ${ago(i.postedAt)}` : ""} · {i.via}
        </p>
        <p className="stats">{stats(i)}</p>
        <a className="open" href={i.url} target="_blank" rel="noreferrer noopener">
          Open on {PLATFORM_NAMES[i.platform]} →
        </a>
      </div>
    </article>
  );
}

export default async function Home({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const niche = nicheBySlug(sp.n ?? "") ?? NICHES[0];
  const platform = (PLATFORMS as readonly string[]).includes(sp.p ?? "") ? (sp.p as Platform) : undefined;
  const window = sp.t === "24h" ? 1 : 7;
  const feed = await getFeed(niche.slug);
  const inWindow = feed.items.filter((i) => {
    const at = AGE_BY_FOUND.has(i.platform) ? i.foundAt : i.postedAt;
    return !at || Date.now() - Date.parse(at) < window * 864e5;
  });
  const shown = platform ? inWindow.filter((i) => i.platform === platform).sort((a, b) => rankKey(b) - rankKey(a)) : mix(inWindow);
  const href = (q: Partial<SP>) => {
    const u = new URLSearchParams();
    const v = { n: niche.slug, p: platform, t: sp.t, ...q };
    for (const [k, x] of Object.entries(v)) if (x) u.set(k, x);
    return `/?${u}`;
  };

  return (
    <main>
      <header>
        <h1>Viral Hunt</h1>
        <p className="sub">Today&apos;s most viral posts by niche, from Facebook, Instagram, Reddit, X and Pinterest. Free, updated every morning.</p>
      </header>

      <nav className="chips" aria-label="Niches">
        {NICHES.map((x) => (
          <Link key={x.slug} href={href({ n: x.slug })} className={`chip ${x.slug === niche.slug ? "on" : ""}`}>
            {x.emoji} {x.name}
          </Link>
        ))}
      </nav>

      <nav className="tabs" aria-label="Platforms">
        <Link href={href({ p: undefined })} className={!platform ? "on" : ""}>
          All ({inWindow.length})
        </Link>
        {PLATFORMS.map((p) => (
          <Link key={p} href={href({ p })} className={platform === p ? "on" : ""}>
            {PLATFORM_NAMES[p]} ({inWindow.filter((i) => i.platform === p).length})
          </Link>
        ))}
        <span className="spacer" />
        <Link href={href({ t: undefined })} className={window === 7 ? "on" : ""}>7 days</Link>
        <Link href={href({ t: "24h" })} className={window === 1 ? "on" : ""}>24 hours</Link>
      </nav>

      <p className="muted small">
        {niche.emoji} {niche.name}: best first.{" "}
        {feed.updatedAt ? `Updated ${ago(feed.updatedAt)}.` : "The first update runs tomorrow morning."} Facebook posts are graded against their own
        Page&apos;s usual (A+ = 10× or more, A = 4×, B = 2×).
      </p>

      {shown.length ? (
        <section className="grid">
          {shown.map((i) => (
            <Card key={i.id} i={i} />
          ))}
        </section>
      ) : (
        <p className="empty">No posts here yet. Check back after the next morning update.</p>
      )}

      <footer>
        <p>
          Use these for ideas and make your own version. Don&apos;t repost other people&apos;s posts: open the original to see it in full. Political posts are
          left out.
        </p>
      </footer>
    </main>
  );
}
