import { NextResponse, type NextRequest } from "next/server";
import { COOKIE, checkToken } from "@/lib/auth";

export async function proxy(request: NextRequest) {
  const ok = await checkToken(request.cookies.get(COOKIE)?.value);
  if (ok) return NextResponse.next();
  if (request.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "login required" }, { status: 401 });
  }
  return NextResponse.redirect(new URL("/login", request.url));
}

export const config = {
  // Everything except the login page/API, the scheduled job (protected by CRON_SECRET) and static files.
  // sr/ holds the Soundness Roots background, style reference and logo: Kie.ai fetches them.
  matcher: ["/((?!login|api/login|api/jobs|_next/|favicon.ico|manifest.webmanifest|sr/).*)"],
};
