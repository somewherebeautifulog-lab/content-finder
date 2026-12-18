import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";
import { get, put } from "@vercel/blob";
import { getRun, isTerminal, startRun } from "@/lib/monid";
import { addSpend } from "@/lib/store";

/**
 * Serves a Pinterest or Facebook image from our own origin so the browser can copy it to the clipboard
 * (cross-site images can't be copied) or download it. Only Pinterest and Facebook image hosts are allowed.
 *
 * With p= (a Facebook post or reel link), a missing or expired picture is found like this:
 *   1. a copy we saved earlier (free);
 *   2. otherwise Monid (AnyAPI facebook.post, about $0.0006) gives the post's picture, which we save
 *      for good, so each post's picture is paid for at most once.
 * Only the logged-in owner reaches this route (proxy.ts), and pictures load only as rows scroll into view.
 */
export const maxDuration = 60;

type Img = { body: ReadableStream | Uint8Array; type: string; name: string };

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const raw = q.get("u") ?? "";
  const post = q.get("p") ?? "";

  let img: Img | null = raw ? await fetchImage(raw) : null;
  if (!img && post) img = await postPicture(post);
  if (!img) return new Response("no image", { status: 404 });

  const headers: Record<string, string> = { "Content-Type": img.type, "Cache-Control": "private, max-age=86400" };
  if (q.get("dl")) headers["Content-Disposition"] = `attachment; filename="${img.name.replace(/[^\w.-]/g, "") || "image.jpg"}"`;
  return new Response(img.body as BodyInit, { headers });
}

async function fetchImage(raw: string): Promise<Img | null> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !/(^|\.)(pinimg\.com|fbcdn\.net)$/i.test(url.hostname)) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    const type = res.headers.get("content-type") ?? "image/jpeg";
    if (!res.ok || !res.body || !type.startsWith("image/")) return null;
    return { body: res.body, type, name: url.pathname.split("/").pop() || "image.jpg" };
  } catch {
    return null;
  }
}

/** A Facebook post's picture: our saved copy, or (once) from Monid. */
async function postPicture(raw: string): Promise<Img | null> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !/(^|\.)facebook\.com$/i.test(url.hostname)) return null;
  const key = createHash("sha1").update(url.href).digest("hex").slice(0, 24);
  const file = `imgcache/${key}.jpg`;
  const none = `imgcache/${key}.none`;

  // 1. Saved earlier.
  const saved = await blobGet(file);
  if (saved) return { body: saved.stream, type: saved.type, name: `${key}.jpg` };
  // A post Monid had no picture for: don't pay again for 14 days.
  const miss = await blobGet(none);
  if (miss) {
    const at = Number(await new Response(miss.stream).text());
    if (Date.now() - at < 14 * 86400_000) return null;
  }

  // 2. Ask Monid for the post's picture.
  let image: string | undefined;
  let cost = 0;
  let answered = false;
  try {
    let run = await startRun({
      provider: "anyapi",
      endpoint: "/facebook.post",
      input: { body: { url: url.href, max_cost_usd: 0.0008 } },
      maxCost: 0.0008,
      tag: "radar-image",
      idempotencyKey: `img-${key}`,
    });
    const until = Date.now() + 45_000;
    while (run.runId && !isTerminal(run) && Date.now() < until) {
      await new Promise((r) => setTimeout(r, 1500));
      run = await getRun(run.runId);
    }
    cost = run.cost?.value ?? 0;
    if (run.status === "COMPLETED") {
      answered = true;
      const out = run.output as { found?: boolean; data?: { image?: string } } | undefined;
      image = out?.data?.image;
    }
  } catch {
    // Monid unreachable: try again next time.
  }
  if (cost > 0) await addSpend([{ kind: "monid", usd: cost, note: "Radar: post picture" }]).catch(() => {});

  if (!image) {
    // Only remember "no picture" when Monid actually answered (not when the wallet is empty or it timed out).
    if (answered) await blobPut(none, String(Date.now()), "text/plain");
    return null;
  }
  const res = await fetchImage(image);
  if (!res) return null;
  const bytes = new Uint8Array(await new Response(res.body as ReadableStream).arrayBuffer());
  await blobPut(file, bytes, res.type);
  return { body: bytes, type: res.type, name: `${key}.jpg` };
}

async function blobGet(path: string): Promise<{ stream: ReadableStream; type: string } | null> {
  try {
    const r = await get(path, { access: "private" });
    if (!r || !r.stream) return null;
    return { stream: r.stream, type: r.blob?.contentType || "image/jpeg" };
  } catch {
    return null;
  }
}

async function blobPut(path: string, data: string | Uint8Array, type: string) {
  try {
    await put(path, data as never, {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: type,
      cacheControlMaxAge: 86400 * 30,
    });
  } catch {
    // Saving is a bonus; the picture is still shown.
  }
}
