// Browser-safe: post draft types and text.

/** The three pages a post can be written for. */
export const TARGETS = {
  HIM: "Healthy Inner Me",
  SR: "Soundness Roots",
  SW: "Stickman Wisdom",
} as const;
export type Target = keyof typeof TARGETS;

export interface PostDraft {
  id: string;
  target: Target;
  /** Where it came from: the viral post or pin. */
  source: { kind: "radar" | "pin"; id: string; url?: string; image?: string; text: string };
  title: string;
  layout: string;
  headline: string;
  subheadline?: string;
  items: { label: string; drawing: string; line: string }[];
  closing?: string;
  banner: string;
  changes: string[];
  spacing?: string;
  similarTo?: string;
  costUsd: number;
  /** The model that wrote it. */
  model?: string;
  /** Soundness Roots posts: caption, first comment and the generated image (from the SR pipeline). */
  sr?: SrPart;
  createdAt: string;
}

export interface SrPart {
  caption: string;
  firstComment?: string;
  /** The full image prompt sent to the image model. */
  prompt: string;
  image?: {
    state: "waiting" | "done" | "failed";
    taskId?: string;
    startedAt: string;
    error?: string;
    note?: string;
    /** Counts new images, so the browser shows the latest one. */
    v: number;
  };
}

/** The draft as text in the same shape as the board posts, for copying. */
export function draftText(d: PostDraft): string {
  const lines = [
    d.title,
    `Layout: ${d.layout}`,
    `Headline: ${d.headline}`,
    d.subheadline ? `Subheadline: ${d.subheadline}` : "",
    "",
    ...d.items.map((it, i) => `${i + 1}. ${it.label} — ${it.drawing}${it.line ? ` — ${it.line}` : ""}`),
    "",
    d.closing ? `Closing: ${d.closing}` : "",
    `Banner: ${d.banner}`,
  ];
  return lines.filter((l, i, a) => l !== "" || (i > 0 && a[i - 1] !== "")).join("\n").trim();
}
