import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { createMeeting, listMeetings } from "@/lib/meetings";

export async function GET(req: Request) {
  const user = getSessionFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const url = new URL(req.url);
  const townId = url.searchParams.get("townId");
  if (!townId) return NextResponse.json({ error: "townId is required" }, { status: 400 });

  const db = getDb();
  return NextResponse.json({ meetings: listMeetings(db, townId) });
}

export async function POST(req: Request) {
  const user = getSessionFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: { townId?: string; roomId?: string; title?: string } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!body.townId) return NextResponse.json({ error: "townId is required" }, { status: 400 });

  const db = getDb();
  const meeting = createMeeting(db, {
    townId: body.townId,
    roomId: body.roomId ?? null,
    title: body.title,
    userId: user.id,
  });
  return NextResponse.json({ ok: true, meeting });
}
