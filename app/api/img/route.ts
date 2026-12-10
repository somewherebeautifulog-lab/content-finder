import type { NextRequest } from "next/server";

/**
 * Serves a Pinterest image from our own origin so the browser can copy it to the clipboard
 * (cross-site images can't be copied) or download it. Only Pinterest and Facebook image hosts are allowed.
 */
export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get("u") ?? "";
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return new Response("bad url", { status: 400 });
  }
  if (url.protocol !== "https:" || !/(^|\.)(pinimg\.com|fbcdn\.net)$/i.test(url.hostname)) {
    return new Response("only Pinterest or Facebook images", { status: 400 });
  }
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok || !res.body) return new Response(`image ${res.status}`, { status: 502 });
  const type = res.headers.get("content-type") ?? "image/jpeg";
  if (!type.startsWith("image/")) return new Response("not an image", { status: 502 });

  const headers: Record<string, string> = { "Content-Type": type, "Cache-Control": "private, max-age=86400" };
  if (request.nextUrl.searchParams.get("dl")) {
    const name = (url.pathname.split("/").pop() || "pin.jpg").replace(/[^\w.-]/g, "");
    headers["Content-Disposition"] = `attachment; filename="${name}"`;
  }
  return new Response(res.body, { headers });
}
