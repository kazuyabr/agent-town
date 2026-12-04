import { NextResponse } from "next/server";
import { createUser, createSession, sessionCookieName } from "@/lib/auth";

/** POST /api/auth/register — create account and start a session. */
export async function POST(req: Request) {
  try {
    const { email, password, name } = await req.json();
    const result = createUser(String(email ?? ""), String(password ?? ""), String(name ?? ""));
    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    const { token, expiresAt } = createSession(result.id);
    const res = NextResponse.json({ user: result });
    res.cookies.set(sessionCookieName(), token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      expires: new Date(expiresAt),
      path: "/",
    });
    return res;
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
