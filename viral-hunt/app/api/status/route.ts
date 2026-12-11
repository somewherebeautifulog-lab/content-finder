import { NextResponse } from "next/server";
import { getJob } from "@/lib/collect";

export const dynamic = "force-dynamic";

/** How today's collection is going. */
export async function GET() {
  const job = await getJob();
  if (!job) return NextResponse.json({ job: null });
  const left: Record<string, number> = {};
  for (const t of job.tasks) left[t.kind] = (left[t.kind] ?? 0) + 1;
  const { tasks, ...rest } = job;
  return NextResponse.json({ ...rest, left, next: tasks.slice(0, 5) });
}
