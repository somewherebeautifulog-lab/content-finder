/** Browser helpers to copy or download images and text (images pass through /api/img). */

export const proxied = (src: string, dl = false) => `/api/img?u=${encodeURIComponent(src)}${dl ? "&dl=1" : ""}`;
/** A post's picture: its link if it still works, else the one on the Facebook post. */
export const postImage = (p: { image?: string; url: string }, dl = false) =>
  `/api/img?${p.image ? `u=${encodeURIComponent(p.image)}&` : ""}p=${encodeURIComponent(p.url)}${dl ? "&dl=1" : ""}`;

/** Copies an image as PNG (the one type every browser's clipboard takes). */
export async function copyImage(src: string) {
  const png = (async () => {
    const blob = await (await fetch(src.startsWith("/api/img") ? src : proxied(src))).blob();
    if (blob.type === "image/png") return blob;
    const bmp = await createImageBitmap(blob);
    const c = document.createElement("canvas");
    c.width = bmp.width;
    c.height = bmp.height;
    c.getContext("2d")!.drawImage(bmp, 0, 0);
    return await new Promise<Blob>((ok, bad) => c.toBlob((b) => (b ? ok(b) : bad(new Error("convert failed"))), "image/png"));
  })();
  // Safari wants the ClipboardItem made right away, with the image still loading.
  await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
}

export const COPY_BLOCKED = "Your browser blocked copying: tap Download, or press and hold the image to copy it.";
