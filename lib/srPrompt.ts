// Image prompt for Soundness Roots, ported from the SR pipeline's tools/vintage_prompts.py
// (vintage magazine style, layouts 1-5). Image #1 = ivory background with the emblem,
// image #2 = the "Sundays" style reference. The logo is never described; it is stamped after.

export interface SrImageSpec {
  layout: 1 | 2 | 3 | 4 | 5;
  headline: string;
  headColors: string;
  subtitle: string;
  subject?: string;
  scene?: string;
  badges?: string;
  items: { title: string; text: string; illustration: string }[];
  closing: string;
  health?: boolean;
}

const HEADER = (layoutNote: string) =>
  "Create ONE Facebook infographic, 4:5 vertical. Use image #1 as the background: warm cream paper (#F9F7F1) with a subtle aged-parchment texture and a soft vignette. " +
  `Image #2 is a STYLE GUIDE ONLY (art style, fonts, colors, number badges): use completely new text and new illustrations, copy none of its words or scenes${layoutNote}.\n\n` +
  "ART STYLE (match image #2 exactly, in every panel and icon): warm nostalgic mid-century Americana illustration, a hand-painted storybook look like vintage magazine art: " +
  "soft painterly gouache shading, gentle outlines, warm golden light, slightly muted retro colors, cozy everyday scenes. Never flat vector, clean cartoon line art, 3D, anime or photorealism.\n\n" +
  "BRAND DESIGN: headline huge, heavy, condensed sans-serif in ALL CAPS; subtitle bold italic serif in near-black; item titles bold condensed sans-serif in near-black; " +
  "body text regular sans-serif in dark gray, large enough to read on a phone. Number badges: solid circles alternating deep burgundy and dark teal-green with white numbers. " +
  "Solid bars and banners: deep teal-green or deep burgundy with cream text. " +
  "Palette ONLY: cream #F9F7F1, deep burgundy #601619, near-black #1D1B19, warm gold #D5A75C, dark teal-green #446A61.\n\n";

const FOOTER = (count: string) =>
  "\n\nRULES: render every piece of text exactly as written, character for character, each once, spelled correctly. The illustration notes are only drawn, never written. " +
  `Add no other words anywhere (no labels, signs or captions inside pictures). Generous margins; nothing cropped.${count}\n\n` +
  "BOTTOM: Image #1 has a small round emblem at the bottom center. Keep that emblem exactly as it is, in the same place and size, and end the design above it with a small gap.";

const DISCLAIMER =
  'Just above the closing message, one small line in dark gray regular sans-serif: "For general information only. Talk to your doctor about your health."\n\n';

function itemLines(items: SrImageSpec["items"]) {
  const out = items.map((it, i) => {
    const line = `${i + 1}. title: "${it.title}"` + (it.text ? ` text: "${it.text}"` : " (title only, no text line)");
    return line + (it.illustration ? ` - illustration: ${it.illustration}` : "");
  });
  if (items.length && !items[0].illustration) out.push("(legend entries have no pictures of their own)");
  return out.join("\n");
}

export function buildSrPrompt(p: SrImageSpec): string {
  const L = p.layout;
  const n = p.items.length;
  let s = HEADER(L === 1 ? "" : "; do NOT copy its two-column grid, follow the LAYOUT below");
  if (L === 1) {
    const rows = Math.ceil(n / 2);
    const order = Array.from({ length: rows }, (_, r) => `${2 * r + 1} and ${2 * r + 2} in row ${r + 1}`).join(", ");
    s +=
      `LAYOUT 1 - LISTICLE GRID: at the top the headline ${p.headColors}, spanning almost the full width, then the subtitle. ` +
      `Below, a two-column grid of exactly ${n} numbered items in exactly ${rows} rows (${order}). ` +
      (rows < 6
        ? `Image #2 has six rows; this design has only ${rows} rows, so make each row taller and each illustration larger, and put nothing after row ${rows}. `
        : `This design has ${rows} rows; keep rows compact and put nothing after row ${rows}. `) +
      "Each item: a number badge, the bold title, 1-2 lines of text under it, and a small painted illustration in a rectangular panel beside the text. " +
      "Thin separators between rows and a thin vertical line between the columns. " +
      "Below the grid a thin rule, then the closing message in bold deep burgundy condensed caps.\n\n";
  } else if (L === 2) {
    s +=
      `LAYOUT 2 - CALLOUT DIAGRAM: a dark teal-green band across the top holding the 2-line headline ${p.headColors}. ` +
      "Under the band the subtitle in bold italic serif. " +
      `In the middle, ONE large central painted illustration of ${p.subject}. Around it exactly ${n} labels, each with a number badge, a bold title, 1-2 lines of text and a small painted icon, ` +
      "each connected to the right part of the central illustration by a thin dark leader line. Labels sit on the plain cream background, evenly spaced, none overlapping the illustration. " +
      "A dark teal-green band across the bottom holding the closing message in cream caps, above the emblem.\n\n";
  } else if (L === 3) {
    const half = Math.ceil(n / 2);
    const third = Math.ceil(n / 3);
    s +=
      `LAYOUT 3 - CUTAWAY SCENE + LEGEND: at the top the headline ${p.headColors}, then the subtitle. ` +
      `Below, ONE large painted ${p.scene}, in a rounded rectangle frame, with exactly ${n} numbered badges (1 to ${n}) placed on the matching spots inside it: ${p.badges}. Each number from 1 to ${n} appears exactly once in the scene; none is repeated or skipped. ` +
      (p.items[0]?.text
        ? `Below the scene, a two-column numbered legend of exactly ${n} entries (1-${half} in the left column, ${half + 1}-${n} in the right column), each entry: the number badge, the bold title, and the text under it in smaller dark gray. `
        : `Below the scene, a three-column numbered legend of exactly ${n} entries (1-${third} in the left column, ${third + 1}-${2 * third} in the middle, ${2 * third + 1}-${n} on the right), each entry: the number badge and the bold title on one line. `) +
      "Then a deep burgundy pill banner holding the closing message in cream caps.\n\n";
  } else if (L === 4) {
    const [cols, rows] = n === 8 ? [4, 2] : [3, Math.ceil(n / 3)];
    const sub = p.items.some((it) => it.text) ? " and 1-2 short lines of text under it" : "";
    s +=
      `LAYOUT 4 - PANEL GRID: at the top the headline ${p.headColors}, then the subtitle in cream bold italic serif inside a highlighted deep burgundy strip across the width. ` +
      `Below, a grid of exactly ${n} bordered panels, ${cols} columns by ${rows} rows, numbered left to right then top to bottom. ` +
      `Each panel: a number badge and the bold title at the top-left${sub}, and its own small painted scene filling the rest of the panel. ` +
      "Thin dark borders around each panel, small even gaps. " +
      "Below the grid a thin rule, then the closing message in bold deep burgundy condensed caps.\n\n";
  } else {
    s +=
      `LAYOUT 5 - HERO BANNER + ICON LIST: at the top the headline ${p.headColors}, then the subtitle in deep burgundy bold italic serif. ` +
      `Below, ONE wide panoramic painted illustration across the full width: ${p.scene}. ` +
      `Below it exactly ${n} rows, each with a small round painted icon on the left, the bold title, and the text on one or two lines beside it; thin separators between rows. ` +
      "Then a deep burgundy bar holding the closing message in cream caps.\n\n";
  }
  if (p.health) s += DISCLAIMER;
  s += `HEADLINE: "${p.headline}"\nSUBTITLE: "${p.subtitle}"\n\nEXACT CONTENT:\n${itemLines(p.items)}\n\nCLOSING MESSAGE: "${p.closing}"`;
  s += FOOTER(` Count before finishing: exactly ${n} items numbered 1 to ${n}, each number badge used once, every word present.`);
  return s;
}
