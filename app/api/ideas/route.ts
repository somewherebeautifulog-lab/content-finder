import { NextResponse } from "next/server";
import { getIdeas, saveIdeas } from "@/lib/store";

/** Use / Skip / Undo an idea. */
export async function POST(request: Request) {
  const { pageId, ideaId, status } = (await request.json()) as {
    pageId: string;
    ideaId: string;
    status: "used" | "skipped" | "new";
  };
  const ideas = await getIdeas(pageId);
  const idea = ideas.find((i) => i.id === ideaId);
  if (!idea) return NextResponse.json({ error: "not found" }, { status: 404 });
  idea.status = status;
  idea.decidedAt = new Date().toISOString();
  await saveIdeas(pageId, ideas);
  return NextResponse.json({ ok: true });
}
