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
  matcher: ["/((?!login|api/login|_next/|favicon.ico).*)"],
};
