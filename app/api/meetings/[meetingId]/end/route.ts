import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { endMeeting, getMeeting } from "@/lib/meetings";

export async function POST(req: Request, { params }: { params: Promise<{ meetingId: string }> }) {
  const user = getSessionFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { meetingId } = await params;
  const db = getDb();
  const existing = getMeeting(db, meetingId);
  if (!existing) return NextResponse.json({ error: "Meeting not found" }, { status: 404 });
  if (existing.createdBy !== user.id && user.role !== "admin") {
    return NextResponse.json({ error: "Forbidden: only host can end" }, { status: 403 });
  }

  const meeting = endMeeting(db, meetingId);
  return NextResponse.json({ ok: true, meeting });
}
