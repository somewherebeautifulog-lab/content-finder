import { NextResponse } from "next/server";
import { tick } from "@/lib/collect";

export const maxDuration = 300;

const PAUSED = true;

/** Called by the Vercel schedule (vercel.json). Protected by CRON_SECRET (header, or ?key= for a manual run). */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const key = new URL(request.url).searchParams.get("key");
  if (!secret || (request.headers.get("authorization") !== `Bearer ${secret}` && key !== secret)) {
    return new Response("Unauthorized", { status: 401 });
  }
  // Paused by the owner (Dec 2026): no new collection until they say so.
  // To restart: set PAUSED to false and put the "daily-collect" schedule back in vercel.json
  // ("*/15 3-5 * * *", path /api/jobs/daily).
  if (PAUSED) return NextResponse.json({ message: "Collection is paused" });
  // ?fresh=1 starts a new run today once the current one is done.
  return NextResponse.json(await tick(180_000, new URL(request.url).searchParams.get("fresh") === "1"));
}
