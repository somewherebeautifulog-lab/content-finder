export type SourceKey =
  | "fbCompetitors"
  | "fbKeywords"
  | "instagram"
  | "pinterest"
  | "reddit"
  | "x"
  | "similar";

export const SOURCE_LABELS: Record<SourceKey, string> = {
  fbCompetitors: "Facebook competitor pages",
  fbKeywords: "Facebook keyword search",
  instagram: "Instagram",
  pinterest: "Pinterest",
  reddit: "Reddit",
  x: "X (Twitter)",
  similar: "More like my viral posts",
};

export interface PageConfig {
  id: string;
  name: string;
  /** Public Facebook page URL, e.g. https://www.facebook.com/yourpage */
  url: string;
  postsPerDay: number;
  ideasPerDay: number;
  /** Roughly how many posts one search round should collect (small batches to start). */
  searchSize: number;
  /** Write ideas automatically after the morning search (off = review found posts first). */
  autoWrite: boolean;
  competitors: string[];
  keywords: string[];
  /** Short notes on tone / audience / things to avoid. */
  voiceNotes: string;
  sources: Record<SourceKey, boolean>;
}

export type Reasoning = "low" | "medium" | "high" | "xhigh" | "max";

export interface AppConfig {
  monthlyCapUsd: number;
  aiModel: string;
  aiReasoning: Reasoning;
  pages: PageConfig[];
}

export type Platform = "facebook" | "instagram" | "pinterest" | "reddit" | "x";

/** One post from any platform, normalized. */
export interface Item {
  key: string; // platform:id
  platform: Platform;
  source: SourceKey | "own";
  query?: string;
  id: string;
  url: string;
  text: string;
  author: string;
  image?: string;
  mediaType?: string;
  postedAt?: string;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  views: number;
  /** Ranking score computed by score.ts */
  score?: number;
  /** Plain-language "why it ranked", e.g. "1.2k shares · 3.1× median" */
  why?: string;
}

/** A found post waiting for review before ideas are written. */
export interface Candidate extends Item {
  topic: string;
  selected: boolean;
}

export interface OwnPostStat {
  id: string;
  url: string;
  text: string;
  image?: string;
  mediaType?: string;
  postedAt?: string;
  likes: number;
  comments: number;
  shares: number;
  shareRatio: number;
  viral: boolean;
  /** Labels from the AI analysis */
  contentType?: string;
  topic?: string;
  format?: string;
}

export interface GroupStat {
  name: string;
  posts: number;
  avgShares: number;
  avgShareRatio: number;
  viral: number;
  /** avg shares of this group ÷ avg shares of the page */
  lift: number;
}

export interface PageAnalysis {
  at: string;
  postsAnalyzed: number;
  medianShares: number;
  avgShareRatio: number;
  summary: string;
  whatGoesViral: string[];
  whatWorks: string[];
  whatFlops: string[];
  byType: GroupStat[];
  byTopic: GroupStat[];
  byFormat: GroupStat[];
  byWeekday: GroupStat[];
  suggestedKeywords: string[];
  searchPhrases: string[];
  costUsd: number;
}

export interface RunRef {
  source: SourceKey | "own";
  query: string;
  platform: Platform;
  runId?: string;
  done: boolean;
  costUsd: number;
  error?: string;
  items: Item[];
}

export interface Job {
  id: string;
  kind: "analyze" | "search" | "viral" | "own";
  startedAt: string;
  /** "own" jobs: where reading the page got to (one Monid call at a time). */
  cursor?: string;
  route?: string;
  calls?: number;
  /** Set while one request is moving the job on, so two don't overlap. */
  busyUntil?: number;
  status: "collecting" | "writing" | "done" | "failed";
  runs: RunRef[];
  message?: string;
  finishedAt?: string;
}

export interface LastJob {
  id: string;
  kind: "analyze" | "search" | "write" | "viral" | "own";
  finishedAt: string;
  status: string;
  message?: string;
  costUsd: number;
}

export interface PageState {
  ownPosts: OwnPostStat[];
  /** When ownPosts were last fetched (saved right away, before the AI step). */
  ownFetchedAt?: string;
  ownAnalyzedAt?: string;
  analysis?: PageAnalysis;
  learnedQueries: string[];
  job?: Job;
  lastJob?: LastJob;
  /** When the found posts were collected; cleared after ideas are written from them. */
  reviewReadyAt?: string;
  seenKeys: string[];
  /** When the last "Find viral posts" search finished, and the searches it used. */
  viralAt?: string;
  viralQueries?: string[];
}

export interface IdeaSource {
  platform: Platform;
  url: string;
  author: string;
  why: string;
  image?: string;
}

export interface Idea {
  id: string;
  createdAt: string;
  status: "new" | "used" | "skipped";
  decidedAt?: string;
  title: string;
  caption: string;
  imageIdea: string;
  whyItWorks: string;
  score: number;
  sources: IdeaSource[];
}

export interface SpendEntry {
  at: string;
  kind: "monid" | "ai";
  usd: number;
  note: string;
}

export interface MonthSpend {
  month: string;
  totalUsd: number;
  entries: SpendEntry[];
}
