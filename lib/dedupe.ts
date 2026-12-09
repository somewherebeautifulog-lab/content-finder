/**
 * Duplicate check: an idea is a duplicate when its words overlap too much with any
 * earlier idea for the page (used, skipped or still new), or with one of the page's own posts.
 */
const STOP = new Set(
  "a an the and or but of to in on for with at by from is are was were be been this that these those it its your you my our we i me us they them their his her he she as so if than then just not no do does did have has had can will would should could about into over under up down out more most very what when where who why how all any each every some such only own same too also here there".split(
    " ",
  ),
);

export function tokens(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2 && !STOP.has(w))
      .map((w) => w.replace(/(ing|ed|es|s)$/, "")),
  );
}

export function similarity(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const w of a) if (b.has(w)) inter++;
  return inter / Math.min(a.size, b.size) * 0.5 + (inter / (a.size + b.size - inter)) * 0.5;
}

export class DupChecker {
  private seen: Set<string>[] = [];
  constructor(texts: string[], private threshold = 0.6) {
    for (const t of texts) this.add(t);
  }
  add(text: string) {
    const t = tokens(text);
    if (t.size) this.seen.push(t);
  }
  isDup(text: string): boolean {
    const t = tokens(text);
    if (t.size < 2) return false;
    return this.seen.some((s) => similarity(t, s) >= this.threshold);
  }
}
