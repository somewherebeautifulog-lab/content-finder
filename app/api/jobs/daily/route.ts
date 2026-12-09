import { NextResponse } from "next/server";
import { tick } from "@/lib/pipeline";

export const maxDuration = 300;

/** Called by the Vercel schedule (see vercel.json). Protected by CRON_SECRET. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  return NextResponse.json(await tick());
}
