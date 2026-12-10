import type { NextRequest } from "next/server";
import { srImage } from "@/lib/srWriter";

/** A Soundness Roots post image (stored privately), for showing and downloading. */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const page = q.get("p") ?? "";
  const id = q.get("id") ?? "";
  if (!/^\w+$/.test(page) || !/^\w+$/.test(id)) return new Response("bad id", { status: 400 });
  const stream = await srImage(page, id);
  if (!stream) return new Response("not found", { status: 404 });
  const headers: Record<string, string> = { "Content-Type": "image/png", "Cache-Control": "private, max-age=3600" };
  if (q.get("dl")) headers["Content-Disposition"] = `attachment; filename="soundness-roots-${id}.png"`;
  return new Response(stream, { headers });
}
