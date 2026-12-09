import { NextResponse } from "next/server";
import { getCandidates, saveCandidates } from "@/lib/store";

/** Tick / untick found posts before ideas are written (by post keys or a whole topic). */
export async function POST(request: Request) {
  const { pageId, keys, topic, selected } = (await request.json()) as {
    pageId: string;
    keys?: string[];
    topic?: string;
    selected: boolean;
  };
  const cands = await getCandidates(pageId);
  const set = new Set(keys ?? []);
  for (const c of cands) if (set.has(c.key) || (topic !== undefined && c.topic === topic)) c.selected = selected;
  await saveCandidates(pageId, cands);
  return NextResponse.json({ selected: cands.filter((c) => c.selected).length });
}
