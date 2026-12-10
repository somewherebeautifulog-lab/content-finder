import sharp from "sharp";

/**
 * Kie.ai image generation (Nano Banana 2), ported from the SR pipeline's kie_rest_image.py,
 * and the logo stamp from its tools/stamp_logo.py.
 */
const CREATE_URL = "https://api.kie.ai/api/v1/jobs/createTask";
const RECORD_URL = "https://api.kie.ai/api/v1/jobs/recordInfo";
export const SR_IMAGE_MODEL = process.env.SR_IMAGE_MODEL || "nano-banana-2";
const RESOLUTION = process.env.SR_IMAGE_RESOLUTION || "1K";

const headers = () => ({ Authorization: `Bearer ${process.env.KIE_API_KEY}`, "Content-Type": "application/json" });

/** Public address of this app, so Kie can fetch the reference images in /public/sr. */
export function appOrigin(fallback?: string) {
  const prod = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return prod ? `https://${prod}` : fallback || "http://localhost:3000";
}

export const srRefs = (origin: string) => [`${origin}/sr/bg_ivory_logo.png`, `${origin}/sr/style_sundays.jpg`];

/** Starts one image. Returns Kie's task id. */
export async function startImage(prompt: string, imageInput: string[]): Promise<string> {
  const body = {
    model: SR_IMAGE_MODEL,
    input: { prompt, aspect_ratio: "4:5", resolution: RESOLUTION, output_format: "png", image_input: imageInput },
  };
  let lastErr = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(CREATE_URL, { method: "POST", headers: headers(), body: JSON.stringify(body), signal: AbortSignal.timeout(60_000) });
    const raw = await res.text();
    let j: { code?: number; msg?: string; data?: { taskId?: string } } = {};
    try {
      j = JSON.parse(raw);
    } catch {
      /* not JSON */
    }
    if (res.status === 401 || j.code === 401) throw new Error("Kie.ai refused the key (401): check KIE_API_KEY in Vercel");
    if (res.status === 402 || j.code === 402) throw new Error("Kie.ai: not enough credits. Top up at kie.ai");
    if (res.ok && j.code === 200 && j.data?.taskId) return j.data.taskId;
    lastErr = `Kie.ai image ${j.code ?? res.status}: ${j.msg ?? raw.slice(0, 200)}`;
    if (!(res.status === 429 || res.status >= 500 || j.code === 429 || (j.code ?? 0) >= 500)) break;
    await new Promise((r) => setTimeout(r, 3000 * 2 ** attempt));
  }
  throw new Error(lastErr);
}

/** Checks a task. Returns the result URL when done, or the state. */
export async function checkImage(taskId: string): Promise<{ state: "waiting" | "success" | "fail"; url?: string; error?: string }> {
  const res = await fetch(`${RECORD_URL}?taskId=${encodeURIComponent(taskId)}`, { headers: headers(), signal: AbortSignal.timeout(30_000) });
  if (res.status >= 500 || res.status === 429) return { state: "waiting" };
  const j = (await res.json().catch(() => ({}))) as { code?: number; msg?: string; data?: { state?: string; resultJson?: string | { resultUrls?: string[] }; failMsg?: string; failCode?: string } };
  if (j.code !== 200) return { state: "fail", error: `Kie.ai ${j.code ?? res.status}: ${j.msg ?? "no answer"}` };
  const d = j.data ?? {};
  if (d.state === "success") {
    const parsed = typeof d.resultJson === "string" ? (JSON.parse(d.resultJson) as { resultUrls?: string[] }) : d.resultJson;
    const url = parsed?.resultUrls?.[0];
    return url ? { state: "success", url } : { state: "fail", error: "Kie.ai finished without an image" };
  }
  if (d.state === "fail") return { state: "fail", error: `Kie.ai: ${d.failMsg || d.failCode || "the image failed"}` };
  return { state: "waiting" };
}

// ---- Logo stamp (tools/stamp_logo.py) ----
const SIZE = 70; // logo size at 1080 wide
const MARGIN = 15; // gap to the bottom edge at 1080 wide
const GAP = 8; // gap kept between the design and the logo
const MIN_MARGIN = 6;

type Raw = { data: Buffer; w: number; h: number };
const gray = (r: Raw, x: number, y: number) => {
  const i = (y * r.w + x) * 4;
  return (r.data[i] * 299 + r.data[i + 1] * 587 + r.data[i + 2] * 114) / 1000;
};

/** Lowest row near the logo spot that holds something other than plain background. */
function contentBottom(r: Raw, x: number, y: number, d: number): number | null {
  const pad = Math.floor(d / 2);
  const x0 = Math.max(0, x - pad);
  const x1 = Math.min(r.w, x + d + pad);
  const top = Math.max(0, y - 1 - Math.round((GAP * r.w) / 1080));
  for (let row = r.h - 3; row >= top; row--) {
    let lo = 255;
    let hi = 0;
    for (let c = x0; c < x1; c++) {
      const g = gray(r, c, row);
      if (g < lo) lo = g;
      if (g > hi) hi = g;
    }
    if (hi - lo > 60) return row;
  }
  return null;
}

/** Paints out the emblem the model copied from the background, so the real logo isn't stamped over a near-miss copy. */
function eraseDrawnLogo(r: Raw, x: number, d: number): boolean {
  const { w, h } = r;
  const cx0 = Math.max(0, x - Math.floor(0.35 * d));
  const cx1 = Math.min(w, x + d + Math.floor(0.35 * d));
  const wx0 = Math.max(0, x - Math.floor(1.5 * d));
  const wx1 = Math.min(w, x + d + Math.floor(1.5 * d));
  const dark = (c: number, row: number) => gray(r, c, row) < 80;
  const any = (a: number, b: number, row: number) => {
    for (let c = a; c < b; c++) if (dark(c, row)) return true;
    return false;
  };
  let row = h - 1;
  while (row > h - 2 * d && !any(cx0, cx1, row)) row--;
  if (row <= h - 2 * d) return false;
  const bottom = row;
  let blank = 0;
  while (row > h - 3 * d) {
    if (any(wx0, cx0, row) || any(cx1, wx1, row)) break;
    blank = any(cx0, cx1, row) ? 0 : blank + 1;
    if (blank >= 4) break;
    row--;
  }
  const top = row + 1;
  let bx0 = Infinity, by0 = Infinity, bx1 = -1, by1 = -1;
  for (let yy = top; yy <= bottom; yy++)
    for (let c = cx0; c < cx1; c++)
      if (dark(c, yy)) {
        bx0 = Math.min(bx0, c);
        by0 = Math.min(by0, yy);
        bx1 = Math.max(bx1, c + 1);
        by1 = Math.max(by1, yy + 1);
      }
  if (bx1 < 0) return false;
  if (bx1 - bx0 > 1.6 * d || by1 - by0 > 1.6 * d) return false; // too big to be the emblem
  const pad = Math.max(3, Math.floor(d / 12));
  const x0 = Math.max(0, bx0 - pad), y0 = Math.max(0, by0 - pad), x1 = Math.min(w - 1, bx1 + pad), y1 = Math.min(h, by1 + pad);
  for (let yy = y0; yy < y1; yy++) {
    const L = [0, 0, 0], R = [0, 0, 0];
    const la = Math.max(0, x0 - 6), rb = Math.min(w, x1 + 6);
    for (let c = la; c < x0; c++) for (let k = 0; k < 3; k++) L[k] += r.data[(yy * w + c) * 4 + k] / Math.max(1, x0 - la);
    for (let c = x1; c < rb; c++) for (let k = 0; k < 3; k++) R[k] += r.data[(yy * w + c) * 4 + k] / Math.max(1, rb - x1);
    for (let c = x0; c < x1; c++) {
      const t = (c - x0) / Math.max(1, x1 - x0);
      const i = (yy * w + c) * 4;
      for (let k = 0; k < 3; k++) r.data[i + k] = Math.max(0, Math.min(255, Math.round(L[k] * (1 - t) + R[k] * t + (Math.random() - 0.5) * 5)));
      r.data[i + 3] = 255;
    }
  }
  return true;
}

/** Downloads the finished image and stamps the real Soundness Roots logo bottom-center. */
export async function stampLogo(imageUrl: string, origin: string): Promise<{ png: Buffer; note?: string }> {
  const res = await fetch(imageUrl, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`Image download ${res.status}`);
  const src = Buffer.from(await res.arrayBuffer());
  const { data, info } = await sharp(src).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const r: Raw = { data, w: info.width, h: info.height };
  const scale = r.w / 1080;
  const d = Math.max(1, Math.round(SIZE * scale));
  const x = Math.floor((r.w - d) / 2);
  let y = r.h - d - Math.round(MARGIN * scale);

  eraseDrawnLogo(r, x, d);
  let style: "ink" | "badge" = "ink";
  let note: string | undefined;
  const gap = Math.round(GAP * scale);
  const cb = contentBottom(r, x, y, d);
  if (cb !== null && cb >= y - gap) {
    const lowest = r.h - d - Math.round(MIN_MARGIN * scale);
    if (cb + gap <= lowest) y = cb + gap;
    else {
      style = "badge"; // design runs into the logo spot: the white-disc logo stays readable
      note = "The design runs into the logo spot, so the logo was stamped on a white disc. Try a new image if it covers text.";
    }
  }
  const logoRes = await fetch(`${origin}/sr/logo_${style}.png`, { signal: AbortSignal.timeout(20_000) });
  if (!logoRes.ok) throw new Error(`Logo file ${logoRes.status}`);
  const logo = await sharp(Buffer.from(await logoRes.arrayBuffer())).resize(d, d).png().toBuffer();
  const png = await sharp(r.data, { raw: { width: r.w, height: r.h, channels: 4 } })
    .composite([{ input: logo, left: x, top: y }])
    .png()
    .toBuffer();
  return { png, note };
}
