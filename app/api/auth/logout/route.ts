import { NextResponse } from "next/server";
import { destroySession, sessionCookieName } from "@/lib/auth";

/** POST /api/auth/logout — destroy the session server-side and clear the cookie. */
export async function POST(req: Request) {
  const cookie = req.headers.get("cookie") ?? "";
  const match = cookie
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${sessionCookieName()}=`));
  if (match) {
    destroySession(decodeURIComponent(match.slice(sessionCookieName().length + 1)));
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set(sessionCookieName(), "", { httpOnly: true, path: "/", maxAge: 0 });
  return res;
}
