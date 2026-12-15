import { exportText } from "@/lib/export";
import { getHunt } from "@/lib/store";

/** The hunt as a .txt file to send to Claude in a chat. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const h = await getHunt(id);
  if (!h) return new Response("Not found", { status: 404 });
  const name = `idea-hunt-${h.topic.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-${h.createdAt.slice(0, 10)}.txt`;
  return new Response(exportText(h), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"` },
  });
}
