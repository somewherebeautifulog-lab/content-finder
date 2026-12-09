import { NextResponse } from "next/server";
import { collectJob, startJob } from "@/lib/pipeline";

export const maxDuration = 300;

/** Manual "Find ideas now" / "Check progress" from the app. */
export async function POST(request: Request) {
  const { pageId, action } = (await request.json()) as { pageId: string; action: "start" | "collect" };
  const message = action === "start" ? await startJob(pageId, true) : await collectJob(pageId);
  return NextResponse.json({ message });
}
