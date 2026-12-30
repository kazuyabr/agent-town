import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { joinMeeting, leaveMeeting, listParticipants } from "@/lib/meetings";

export async function GET(req: Request, { params }: { params: Promise<{ meetingId: string }> }) {
  const user = getSessionFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { meetingId } = await params;
  const db = getDb();
  return NextResponse.json({ participants: listParticipants(db, meetingId) });
}

export async function POST(req: Request, { params }: { params: Promise<{ meetingId: string }> }) {
  const user = getSessionFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { meetingId } = await params;
  const db = getDb();
  const participant = joinMeeting(db, meetingId, user.id);
  if (!participant)
    return NextResponse.json({ error: "Meeting not found or already ended" }, { status: 404 });
  return NextResponse.json({ ok: true, participant });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ meetingId: string }> }) {
  const user = getSessionFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { meetingId } = await params;
  const db = getDb();
  leaveMeeting(db, meetingId, user.id);
  return NextResponse.json({ ok: true });
}
