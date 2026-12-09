import { NextResponse } from "next/server";
import { collectJob, findPages, previewSearch, startAnalysis, startSearch, writeFromSelected } from "@/lib/pipeline";
import { addSpend } from "@/lib/store";

export const maxDuration = 300;

type Body = { pageId: string; action: "analyze" | "preview" | "search" | "collect" | "write" | "findPages"; keys?: string[]; query?: string };

/** Every step the app can start by hand. */
export async function POST(request: Request) {
  const b = (await request.json()) as Body;
  switch (b.action) {
    case "analyze":
      return NextResponse.json({ message: await startAnalysis(b.pageId) });
    case "preview":
      return NextResponse.json(await previewSearch(b.pageId));
    case "search":
      return NextResponse.json({ message: await startSearch(b.pageId, b.keys) });
    case "collect":
      return NextResponse.json({ message: await collectJob(b.pageId) });
    case "write":
      return NextResponse.json({ message: await writeFromSelected(b.pageId) });
    case "findPages": {
      if (!b.query?.trim()) return NextResponse.json({ pages: [] });
      try {
        const r = await findPages(b.query.trim());
        await addSpend([{ kind: "monid", usd: r.costUsd, note: `find pages: ${b.query}` }]);
        return NextResponse.json(r);
      } catch (e) {
        return NextResponse.json({ pages: [], error: e instanceof Error ? e.message : String(e) });
      }
    }
  }
  return NextResponse.json({ error: "unknown action" }, { status: 400 });
}
