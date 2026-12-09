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

export interface OwnPostStat {
  id: string;
  url: string;
  text: string;
  image?: string;
  postedAt?: string;
  likes: number;
  comments: number;
  shares: number;
  shareRatio: number;
  viral: boolean;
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
  startedAt: string;
  status: "collecting" | "writing" | "done" | "failed";
  runs: RunRef[];
  message?: string;
  finishedAt?: string;
}

export interface PageState {
  ownPosts: OwnPostStat[];
  ownAnalyzedAt?: string;
  learnedQueries: string[];
  job?: Job;
  lastJob?: { id: string; finishedAt: string; status: string; message?: string; ideas: number; costUsd: number };
  seenKeys: string[];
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
