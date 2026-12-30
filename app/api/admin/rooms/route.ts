import { NextResponse } from "next/server";
import { getSessionFromRequest, isAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";

export interface CreateRoomBody {
  companyId: string;
  name: string;
  type: "office" | "meeting" | "conference" | "consultation" | "workspace";
  capacity: number;
  capabilities: string[];
  orchestratorAgentId?: string;
  videoCallEnabled: boolean;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const companyId = url.searchParams.get("companyId");

  const admin = getSessionFromRequest(req);
  if (!admin || !isAdmin(admin)) {
    return NextResponse.json({ error: "Forbidden: admin required" }, { status: 403 });
  }

  const db = getDb();

  if (companyId) {
    const rows = db
      .prepare("SELECT * FROM rooms WHERE companyId = ? ORDER BY name")
      .all(companyId) as any[];
    return NextResponse.json({ rooms: rows });
  }

  // List all rooms (no companyId filter)
  const rows = db.prepare("SELECT * FROM rooms ORDER BY companyId, name").all() as any[];
  return NextResponse.json({ rooms: rows });
}

export async function POST(req: Request) {
  const body: CreateRoomBody = await req.json();

  const admin = getSessionFromRequest(req);
  if (!admin || !isAdmin(admin)) {
    return NextResponse.json({ error: "Forbidden: admin required" }, { status: 403 });
  }

  const db = getDb();

  // Validate required fields
  if (!body.companyId || !body.name || !body.type || body.capacity === undefined) {
    return NextResponse.json({ error: "companyId, name, type and capacity are required" }, { status: 400 });
  }

  if (!body.capabilities || !Array.isArray(body.capabilities)) {
    return NextResponse.json({ error: "capabilities array is required" }, { status: 400 });
  }

  // Validate room type
  const validTypes: (CreateRoomBody["type"] | string)[] = [
    "office",
    "meeting",
    "conference",
    "consultation",
    "workspace",
  ];
  if (!validTypes.includes(body.type)) {
    return NextResponse.json({ error: "Invalid room type" }, { status: 400 });
  }

  try {
    db.exec("BEGIN IMMEDIATE");

    // Check if room name already exists in this company
    const existing = db.prepare("SELECT id FROM rooms WHERE companyId = ? AND name = ?").get(
      body.companyId,
      body.name
    ) as any;
    if (existing) {
      db.exec("ROLLBACK");
      return NextResponse.json({ error: "Room name already exists in this company" }, { status: 409 });
    }

    const id = crypto.randomUUID();
    const capabilitiesJson = JSON.stringify(body.capabilities ?? []);
    const videoFlag = body.videoCallEnabled ? 1 : 0;
    db.prepare(
      "INSERT INTO rooms (id, companyId, name, type, capacity, capabilities, orchestratorAgentId, videoCallEnabled) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
    ).run(id, body.companyId, body.name, body.type, body.capacity, capabilitiesJson, body.orchestratorAgentId ?? null, videoFlag);

    db.exec("COMMIT");
    return NextResponse.json({ ok: true, room: { id, ...body } });
  } catch (error) {
    db.exec("ROLLBACK");
    console.error("Failed to create room:", error);
    return NextResponse.json({ error: "Failed to create room" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const url = new URL(req.url);
  const roomId = url.searchParams.get("roomId");

  const admin = getSessionFromRequest(req);
  if (!admin || !isAdmin(admin)) {
    return NextResponse.json({ error: "Forbidden: admin required" }, { status: 403 });
  }

  const db = getDb();

  if (!roomId) {
    return NextResponse.json({ error: "roomId is required" }, { status: 400 });
  }

  try {
    db.exec("BEGIN IMMEDIATE");
    const result = db.prepare("DELETE FROM rooms WHERE id = ?").run(roomId);
    const changes = result.changes;
    db.exec("COMMIT");

    if (changes > 0) {
      return NextResponse.json({ ok: true });
    } else {
      return NextResponse.json({ error: "Room not found" }, { status: 404 });
    }
  } catch (error) {
    db.exec("ROLLBACK");
    console.error("Failed to delete room:", error);
    return NextResponse.json({ error: "Failed to delete room" }, { status: 500 });
  }
}