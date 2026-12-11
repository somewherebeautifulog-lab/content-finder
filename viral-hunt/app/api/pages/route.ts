import { NextResponse } from "next/server";
import { NICHES } from "@/lib/niches";
import { getNicheState } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Which Facebook Pages each niche follows, and how on-topic their posts have been. */
export async function GET() {
  const out = await Promise.all(
    NICHES.map(async (n) => {
      const st = await getNicheState(n.slug);
      return {
        niche: n.slug,
        fixed: n.fbPages ?? [],
        pages: st.pages.map((p) => ({ url: p.url, name: p.name, fixed: !!p.fixed, checked: p.checked ?? 0, hits: p.hits ?? 0 })),
      };
    }),
  );
  return NextResponse.json(out);
}
