import { NextResponse } from "next/server";
import { getConfig, newPage, saveConfig } from "@/lib/store";
import type { AppConfig, PageConfig } from "@/lib/types";

const lines = (v: unknown) =>
  Array.isArray(v) ? v.map(String).map((s) => s.trim()).filter(Boolean) : String(v ?? "").split(/\n|,/).map((s) => s.trim()).filter(Boolean);

const clampInt = (v: unknown, min: number, max: number, def: number) => {
  const n = Math.round(Number(v));
  return isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};

export async function GET() {
  return NextResponse.json(await getConfig());
}

export async function POST(request: Request) {
  const body = (await request.json()) as Partial<AppConfig> & { addPage?: boolean; removePageId?: string };
  const cfg = await getConfig();
  if (body.monthlyCapUsd !== undefined) cfg.monthlyCapUsd = Math.max(0, Number(body.monthlyCapUsd) || 0);
  if (body.aiModel) cfg.aiModel = String(body.aiModel).trim();
  if (body.aiReasoning && ["low", "medium", "high", "xhigh", "max"].includes(body.aiReasoning)) cfg.aiReasoning = body.aiReasoning;
  if (body.pages) {
    cfg.pages = body.pages.map((p: Partial<PageConfig>) => {
      const base = cfg.pages.find((x) => x.id === p.id) ?? newPage();
      return {
        ...base,
        name: String(p.name ?? base.name).trim() || base.name,
        url: String(p.url ?? base.url).trim(),
        postsPerDay: clampInt(p.postsPerDay, 1, 100, base.postsPerDay),
        ideasPerDay: clampInt(p.ideasPerDay, 5, 150, base.ideasPerDay),
        searchSize: clampInt(p.searchSize, 30, 500, base.searchSize),
        autoWrite: p.autoWrite === undefined ? base.autoWrite : !!p.autoWrite,
        competitors: lines(p.competitors ?? base.competitors).slice(0, 30),
        keywords: lines(p.keywords ?? base.keywords).slice(0, 30),
        voiceNotes: String(p.voiceNotes ?? base.voiceNotes).slice(0, 1500),
        sources: { ...base.sources, ...(p.sources ?? {}) },
      };
    });
  }
  if (body.addPage) cfg.pages.push(newPage(`Page ${cfg.pages.length + 1}`));
  if (body.removePageId) cfg.pages = cfg.pages.filter((p) => p.id !== body.removePageId);
  await saveConfig(cfg);
  return NextResponse.json(cfg);
}
