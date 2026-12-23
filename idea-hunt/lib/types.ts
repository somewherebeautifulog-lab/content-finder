/** One Reddit post where someone may describe a problem. */
export interface RedditPost {
  id: string;
  title: string;
  body: string;
  subreddit: string;
  author: string;
  url: string;
  createdAt: string;
  score: number;
  comments: number;
  /** How many "pain" phrases the post uses ("is there an app", "I'd pay"...). */
  pain: number;
  rank: number;
  query: string;
  topComments?: RedditComment[];
}

export interface RedditComment {
  id: string;
  author: string;
  body: string;
  score: number;
  url: string;
}

export interface AppInfo {
  store: "apple" | "google";
  id: string;
  name: string;
  developer: string;
  url: string;
  icon?: string;
  rating: number;
  /** App Store: number of ratings. Google Play: lower bound of installs. */
  ratingCount?: number;
  downloads?: string;
  reviews: AppReview[];
}

export interface AppReview {
  id: string;
  rating: number;
  title: string;
  text: string;
  date: string;
  author: string;
}

/** Where a quote or mention comes from: R3 = post 3, C3.2 = its comment 2, V1.4 = review 4 of app 1. */
export interface SourceRef {
  ref: string;
  kind: "post" | "comment" | "review";
  author: string;
  url: string;
  label: string;
}

export interface Problem {
  title: string;
  who: string;
  description: string;
  /** Distinct people who describe it (counted from the refs, not guessed). */
  people: number;
  refs: SourceRef[];
  quotes: { text: string; source?: SourceRef }[];
  existingApps: string[];
  whyTheyFail: string;
  idea: { name: string; type: string; pitch: string; v1: string; pricing: string };
  listingWords: string[];
  score: number;
  scoreReason: string;
  saved?: boolean;
}

/** Humor mode: a running joke crafters share, with lines ready for a shirt, mug or pin. */
export interface Joke {
  theme: string;
  why: string;
  /** Distinct people who joke about it (counted from the refs). */
  people: number;
  /** Upvotes of the posts and comments it comes from. */
  upvotes: number;
  refs: SourceRef[];
  quotes: { text: string; source?: SourceRef }[];
  /** Short original lines for a T-shirt, mug or Pinterest quote pin. */
  lines: string[];
  score: number;
  saved?: boolean;
}

export type HuntMode = "ideas" | "humor";

export type StepName = "reddit" | "comments" | "apps" | "analyze";
export type StepState = "todo" | "running" | "done" | "error" | "skip";

export interface Hunt {
  id: string;
  topic: string;
  subreddits: string[];
  createdAt: string;
  steps: Record<StepName, StepState>;
  stepNotes: Partial<Record<StepName, string>>;
  posts: RedditPost[];
  apps: AppInfo[];
  summary?: string;
  problems: Problem[];
  /** "humor": funny posts and T-shirt lines instead of app ideas. */
  mode?: HuntMode;
  jokes?: Joke[];
  costUsd: number;
}

export interface HuntSummary {
  id: string;
  topic: string;
  createdAt: string;
  costUsd: number;
  posts: number;
  apps: number;
  problems: number;
  top?: string;
  humor?: boolean;
  done: boolean;
}
