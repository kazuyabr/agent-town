import { NextResponse } from "next/server";
import { createUser, createSession, sessionCookieName } from "@/lib/auth";

/** POST /api/auth/register — create account and start a session. */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null) as { email?: unknown; password?: unknown; name?: unknown } | null;
    if (!body || typeof body.email !== "string" || typeof body.password !== "string") {
      return NextResponse.json({ error: "Email and password are required" }, { status: 400 });
    }
    const { email, password } = body;
    const name = typeof body.name === "string" ? body.name : "";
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
