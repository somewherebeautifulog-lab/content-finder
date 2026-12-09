import { NextResponse } from "next/server";
import { getConfig, saveConfig } from "@/lib/store";

/** Quick edits from the page tab: page link, competitors and keywords. */
export async function POST(request: Request) {
  const b = (await request.json()) as {
    pageId: string;
    url?: string;
    addCompetitor?: string;
    removeCompetitor?: string;
    addKeyword?: string;
    removeKeyword?: string;
  };
  const cfg = await getConfig();
  const page = cfg.pages.find((p) => p.id === b.pageId);
  if (!page) return NextResponse.json({ error: "unknown page" }, { status: 404 });
  const clean = (s: string) => s.trim().replace(/\/+$/, "");
  if (b.url !== undefined) page.url = clean(b.url);
  if (b.addCompetitor?.trim() && !page.competitors.includes(clean(b.addCompetitor))) page.competitors.push(clean(b.addCompetitor));
  if (b.removeCompetitor) page.competitors = page.competitors.filter((c) => c !== b.removeCompetitor);
  if (b.addKeyword?.trim() && !page.keywords.some((k) => k.toLowerCase() === b.addKeyword!.trim().toLowerCase()))
    page.keywords.push(b.addKeyword.trim());
  if (b.removeKeyword) page.keywords = page.keywords.filter((k) => k !== b.removeKeyword);
  await saveConfig(cfg);
  return NextResponse.json({ page });
}
