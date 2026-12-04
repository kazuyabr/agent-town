import { NextResponse } from "next/server";
import { authenticate, createSession, sessionCookieName } from "@/lib/auth";

/** POST /api/auth/login — verify credentials and start a session. */
export async function POST(req: Request) {
  try {
    const { email, password } = await req.json();
    const result = authenticate(String(email ?? ""), String(password ?? ""));
    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: 401 });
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
