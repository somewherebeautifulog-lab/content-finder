import { NextResponse } from "next/server";
import { collectJob, fetchOwnOnly, findPages, startViral, previewSearch, startAnalysis, startSearch, writeFromSelected } from "@/lib/pipeline";
import { addSpend } from "@/lib/store";
import { clearPins, getPinterest, markPin, searchPins } from "@/lib/pinterest";
import { deleteDraft, makePost, type Target } from "@/lib/postWriter";
import { pollSrImage, rerollSrImage } from "@/lib/srWriter";
import { STARTER_PAGES, getOldPosts, importFilePosts, type FileRow, setNicheOn, getRadar, addWatch, markRadarPost, clearAuto, dismissSuggestions, removeWatch, startFind, startScan, stepRadar, stopRadar } from "@/lib/radar";

export const maxDuration = 300;

type Body = { pageId: string; url?: string; action: "makePost" | "draftDelete" | "srImage" | "srReroll" | "pinSearch" | "pinClear" | "pinUse" | "radarUse" | "radarFind" | "radarScan" | "radarStep" | "radarStop" | "radarAdd" | "radarRemove" | "radarClearAuto" | "radarNiches" | "radarNicheOn" | "radarImport" | "radarOld" | "radarDismiss" | "radarStarter" | "analyze" | "fetchOwn" | "viral" | "preview" | "search" | "collect" | "write" | "findPages"; keys?: string[]; query?: string; queries?: string; only?: string; onlyNew?: boolean; id?: string; used?: boolean; target?: string; kind?: "radar" | "pin"; note?: string; rows?: FileRow[] };

/** Every step the app can start by hand. */
export async function POST(request: Request) {
  const b = (await request.json()) as Body;
  switch (b.action) {
    case "makePost": {
      const id = b.id ?? "";
      let source;
      if (b.kind === "pin") {
        const p = (await getPinterest(b.pageId)).items.find((x) => x.id === id);
        if (p) source = { kind: "pin" as const, id, url: p.link || p.boardUrl || p.url, image: p.image, text: [p.title, p.text].filter(Boolean).join("\n") };
      } else {
        const rd = await getRadar(b.pageId);
        const p = rd.posts.find((x) => x.id === id) ?? (await getOldPosts(b.pageId, "*")).find((x) => x.id === id);
        if (p) source = { kind: "radar" as const, id, url: p.url, image: p.image, text: p.text };
      }
      if (!source) return NextResponse.json({ error: "That post is no longer in the list" });
      return NextResponse.json(await makePost(b.pageId, (b.target ?? "HIM") as Target, source, b.note?.slice(0, 500)));
    }
    case "srImage":
      return NextResponse.json({ draft: await pollSrImage(b.pageId, b.id ?? "") });
    case "srReroll":
      return NextResponse.json({ draft: await rerollSrImage(b.pageId, b.id ?? "") });
    case "draftDelete":
      await deleteDraft(b.pageId, b.id ?? "");
      return NextResponse.json({ ok: true });
    case "analyze":
      return NextResponse.json({ message: await startAnalysis(b.pageId) });
    case "pinSearch":
      return NextResponse.json({ message: await searchPins(b.pageId, b.queries, b.only, !!b.onlyNew) });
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
      return NextResponse.json({ message: await startScan(b.pageId, b.target || undefined) });
    case "radarStep":
      try {
        return NextResponse.json({ message: await stepRadar(b.pageId) });
      } catch (e) {
        console.error("radarStep", e);
        return NextResponse.json({ message: `The read hit an error, retrying: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300) });
      }
    case "radarStop":
      return NextResponse.json({ message: await stopRadar(b.pageId) });
    case "radarAdd":
      await addWatch(b.pageId, b.url ?? "", b.target);
      return NextResponse.json({ message: "added" });
    case "radarStarter":
      await addWatch(b.pageId, STARTER_PAGES.join(" "));
      return NextResponse.json({ message: "Added the recommended pages. Press “Read pages now”." });
    case "radarOld":
      return NextResponse.json({ posts: await getOldPosts(b.pageId, b.target || "all") });
    case "radarImport":
      return NextResponse.json({ message: await importFilePosts(b.pageId, b.rows ?? []) });
    case "radarNicheOn":
      return NextResponse.json({ message: await setNicheOn(b.pageId, b.target ?? "", b.used !== false) });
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
