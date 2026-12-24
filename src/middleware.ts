import { NextResponse, type NextRequest } from "next/server";
import { NO_ACTIVITY_HEADER, SESSION_COOKIE, refreshSession, verifySession } from "@/lib/session";

export async function middleware(req: NextRequest) {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const session = await verifySession(token);
  const path = req.nextUrl.pathname;
  if (!session) {
    // The browser's idle timer asks /api/session; answer it plainly rather than with the sign-in page.
    if (path === "/api/session") return new Response(null, { status: 401 });
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    // A cookie that no longer verifies means the session timed out (or was ended): say so on the sign-in page.
    url.search = token ? "?expired=1" : "";
    const res = NextResponse.redirect(url);
    if (token) res.cookies.delete(SESSION_COOKIE);
    return res;
  }
  // Accounts with a temporary password must set their own before using anything else.
  if (session.mcp && path !== "/account" && path !== "/api/session") {
    if (path.startsWith("/api/")) return new Response("Set a new password first.", { status: 403 });
    const url = req.nextUrl.clone();
    url.pathname = "/account";
    url.search = "";
    return NextResponse.redirect(url);
  }
  const res = NextResponse.next();
  // Any request the user made counts as activity: push the idle deadline back.
  if (!req.headers.get(NO_ACTIVITY_HEADER)) {
    const fresh = await refreshSession(session, path === "/api/session");
    if (fresh) res.cookies.set(SESSION_COOKIE, fresh, {
      httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/",
      maxAge: Math.max(0, session.exp - Math.floor(Date.now() / 1000)),
    });
  }
  return res;
}

// /api/v1 uses API keys, not sessions, and is checked in the route handlers.
export const config = {
  matcher: ["/((?!login|api/v1|_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|brand/).*)"],
};
