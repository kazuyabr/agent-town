import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";

/** GET /api/auth/session — returns the current user (or null). */
export async function GET(req: Request) {
  const user = getSessionFromRequest(req);
  return NextResponse.json({ user });
}
