import { NextResponse } from "next/server";
import { tick } from "@/lib/collect";

export const maxDuration = 300;

/** Called by the Vercel schedule (vercel.json). Protected by CRON_SECRET (header, or ?key= for a manual run). */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const key = new URL(request.url).searchParams.get("key");
  if (!secret || (request.headers.get("authorization") !== `Bearer ${secret}` && key !== secret)) {
    return new Response("Unauthorized", { status: 401 });
  }
  return NextResponse.json(await tick());
}
