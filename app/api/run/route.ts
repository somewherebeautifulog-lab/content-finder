import { NextResponse } from "next/server";
import { collectJob, fetchOwnOnly, findPages, startViral, previewSearch, startAnalysis, startSearch, writeFromSelected } from "@/lib/pipeline";
import { addSpend } from "@/lib/store";
import { clearPins, markPin, searchPins } from "@/lib/pinterest";
import { STARTER_PAGES, addWatch, markRadarPost, clearAuto, dismissSuggestions, removeWatch, startFind, startScan, stepRadar } from "@/lib/radar";

export const maxDuration = 300;

type Body = { pageId: string; url?: string; action: "pinSearch" | "pinClear" | "pinUse" | "radarUse" | "radarFind" | "radarScan" | "radarStep" | "radarAdd" | "radarRemove" | "radarClearAuto" | "radarDismiss" | "radarStarter" | "analyze" | "fetchOwn" | "viral" | "preview" | "search" | "collect" | "write" | "findPages"; keys?: string[]; query?: string; queries?: string; only?: string; id?: string; used?: boolean };

/** Every step the app can start by hand. */
export async function POST(request: Request) {
  const b = (await request.json()) as Body;
  switch (b.action) {
    case "analyze":
      return NextResponse.json({ message: await startAnalysis(b.pageId) });
    case "pinSearch":
      return NextResponse.json({ message: await searchPins(b.pageId, b.queries, b.only) });
    case "pinUse":
      await markPin(b.pageId, b.id ?? "", b.used !== false);
      return NextResponse.json({ ok: true });
    case "radarUse":
      await markRadarPost(b.pageId, b.id ?? "", b.used !== false);
      return NextResponse.json({ ok: true });
    case "pinClear":
      await clearPins(b.pageId);
      return NextResponse.json({ message: "Cleared" });
    case "radarFind":
      return NextResponse.json({ message: await startFind(b.pageId) });
    case "radarScan":
      return NextResponse.json({ message: await startScan(b.pageId) });
    case "radarStep":
      return NextResponse.json({ message: await stepRadar(b.pageId) });
    case "radarAdd":
      await addWatch(b.pageId, b.url ?? "");
      return NextResponse.json({ message: "added" });
    case "radarStarter":
      await addWatch(b.pageId, STARTER_PAGES.join(" "));
      return NextResponse.json({ message: "Added the US nostalgia pages. Press “Read pages now”." });
    case "radarClearAuto":
      await clearAuto(b.pageId);
      return NextResponse.json({ message: "Removed the automatically added pages" });
    case "radarDismiss":
      await dismissSuggestions(b.pageId, b.url);
      return NextResponse.json({ message: "" });
    case "radarRemove":
      await removeWatch(b.pageId, b.url ?? "");
      return NextResponse.json({ message: "removed" });
    case "fetchOwn":
      return NextResponse.json({ message: await fetchOwnOnly(b.pageId) });
    case "viral":
      return NextResponse.json({ message: await startViral(b.pageId) });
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
