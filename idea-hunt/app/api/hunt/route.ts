import { NextResponse } from "next/server";
import { STEPS, newHunt, runStep } from "@/lib/hunt";
import { deleteHunt, getHunt, saveHunt } from "@/lib/store";
import type { StepName } from "@/lib/types";

export const maxDuration = 300;

type Body =
  | { action: "create"; topic: string; subreddits?: string; reddit?: boolean; apps?: boolean; mode?: "ideas" | "humor" }
  | { action: "step"; id: string; step: StepName }
  | { action: "rerun"; id: string; step: StepName }
  | { action: "save"; id: string; index: number; saved: boolean }
  | { action: "delete"; id: string };

export async function POST(request: Request) {
  const b = (await request.json()) as Body;
  try {
    switch (b.action) {
      case "create": {
        if (!b.topic?.trim()) return NextResponse.json({ error: "Type a topic first" }, { status: 400 });
        if (!b.reddit && !b.apps && b.mode !== "humor") return NextResponse.json({ error: "Pick Reddit, app reviews or both" }, { status: 400 });
        const h = newHunt(b.topic, (b.subreddits ?? "").split(/[\s,]+/), !!b.reddit, !!b.apps, b.mode === "humor" ? "humor" : "ideas");
        await saveHunt(h);
        return NextResponse.json({ id: h.id });
      }
      case "step": {
        if (!STEPS.includes(b.step)) return NextResponse.json({ error: "Unknown step" }, { status: 400 });
        const h = await runStep(b.id, b.step);
        return NextResponse.json({ state: h.steps[b.step], note: h.stepNotes[b.step] });
      }
      case "rerun": {
        const h = await getHunt(b.id);
        if (!h || !STEPS.includes(b.step)) return NextResponse.json({ error: "Not found" }, { status: 404 });
        h.steps[b.step] = "todo";
        await saveHunt(h);
        return NextResponse.json({ ok: true });
      }
      case "save": {
        const h = await getHunt(b.id);
        const p = h?.mode === "humor" ? h.jokes?.[b.index] : h?.problems[b.index];
        if (!h || !p) return NextResponse.json({ error: "Not found" }, { status: 404 });
        p.saved = b.saved || undefined;
        await saveHunt(h);
        return NextResponse.json({ ok: true });
      }
      case "delete":
        await deleteHunt(b.id);
        return NextResponse.json({ ok: true });
    }
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
