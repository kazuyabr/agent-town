import { NextResponse } from "next/server";
import { getSessionFromRequest, isAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";

export interface BindSeatBody {
  agentId: string;
  seatId: string;
  roomId?: string;
}

export async function POST(req: Request) {
  const body: BindSeatBody = await req.json();

  const admin = getSessionFromRequest(req);
  if (!admin || !isAdmin(admin)) {
    return NextResponse.json({ error: "Forbidden: admin required" }, { status: 403 });
  }

  const db = getDb();

  if (!body.agentId || !body.seatId) {
    return NextResponse.json({ error: "agentId and seatId are required" }, { status: 400 });
  }

  try {
    db.exec("BEGIN IMMEDIATE");

    // Check if seat already bound to another agent in this room
    const checkRoom = body.roomId
      ? " AND roomId = ?"
      : "";
    const existing = db.prepare(
      `SELECT * FROM seats WHERE seatId = ?${checkRoom}`
    ).get(body.seatId, body.roomId ?? null) as any;

    if (existing && existing.agentId !== body.agentId) {
      db.exec("ROLLBACK");
      return NextResponse.json({ error: "Seat is already bound to another agent" }, { status: 409 });
    }

    // If seat is unbound (existing is null or agentId matches), bind it
    db.prepare(
      "INSERT INTO seats (seatId, agentId, roomId) VALUES (?, ?, ?) ON CONFLICT REPLACE"
    ).run(body.seatId, body.agentId, body.roomId ?? null);

    db.exec("COMMIT");
    return NextResponse.json({ ok: true, seat: { seatId: body.seatId, agentId: body.agentId, roomId: body.roomId } });
  } catch (error) {
    db.exec("ROLLBACK");
    console.error("Failed to bind seat:", error);
    return NextResponse.json({ error: "Failed to bind seat" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const url = new URL(req.url);
  const seatId = url.searchParams.get("seatId");

  const admin = getSessionFromRequest(req);
  if (!admin || !isAdmin(admin)) {
    return NextResponse.json({ error: "Forbidden: admin required" }, { status: 403 });
  }

  const db = getDb();

  if (!seatId) {
    return NextResponse.json({ error: "seatId is required" }, { status: 400 });
  }

  try {
    db.exec("BEGIN IMMEDIATE");
    const result = db.prepare("DELETE FROM seats WHERE seatId = ?").run(seatId);
    const changes = result.changes;
    db.exec("COMMIT");

    if (changes > 0) {
      return NextResponse.json({ ok: true });
    } else {
      return NextResponse.json({ error: "Seat binding not found" }, { status: 404 });
    }
  } catch (error) {
    db.exec("ROLLBACK");
    console.error("Failed to unbind seat:", error);
    return NextResponse.json({ error: "Failed to unbind seat" }, { status: 500 });
  }
}