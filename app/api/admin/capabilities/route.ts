import { NextResponse } from "next/server";
import { getSessionFromRequest, isAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";

export interface AssignCapabilityBody {
  agentId: string;
  capability: string;
  roomId?: string;
}

export interface UnassignCapabilityBody {
  id: string;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const method = url.searchParams.get("method") || "list";

  const admin = getSessionFromRequest(req);
  if (!admin || !isAdmin(admin)) {
    return NextResponse.json({ error: "Forbidden: admin required" }, { status: 403 });
  }

  if (method === "list") {
    const db = getDb();
    const rows = db.prepare("SELECT id, name, assigned, agentId, roomId FROM capabilities ORDER BY name").all() as any[];
    return NextResponse.json({ capabilities: rows });
  }

  if (method === "assign") {
    let body: any = null;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
    if (!body?.agentId || !body?.capability) {
      return NextResponse.json({ error: "agentId and capability are required" }, { status: 400 });
    }

    const db = getDb();
    try {
      db.exec("BEGIN IMMEDIATE");
      // Check if capability exists, if not create it
      const existing = db.prepare("SELECT id FROM capabilities WHERE name = ?").get(body.capability) as { id: string } | undefined;
      if (!existing) {
        const id = crypto.randomUUID();
        db.prepare("INSERT INTO capabilities (id, name, assigned, agentId, roomId) VALUES (?, ?, ?, ?, ?)").run(id, body.capability, true, body.agentId, body.roomId ?? null);
        db.exec("COMMIT");
        return NextResponse.json({ ok: true, capability: { id, name: body.capability, assigned: true, agentId: body.agentId, roomId: body.roomId } });
      } else {
        // Update existing capability assignment
        db.prepare("UPDATE capabilities SET assigned = ?, agentId = ?, roomId = ? WHERE name = ?").run(true, body.agentId, body.roomId ?? null, body.capability);
        db.exec("COMMIT");
        return NextResponse.json({ ok: true, capability: { id: existing.id, name: body.capability, assigned: true, agentId: body.agentId, roomId: body.roomId } });
      }
    } catch (error) {
      db.exec("ROLLBACK");
      console.error("Failed to assign capability:", error);
      return NextResponse.json({ error: "Failed to assign capability" }, { status: 500 });
    }
  }

  if (method === "unassign") {
    let body: any = null;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
    if (!body?.id) {
      return NextResponse.json({ error: "capability id is required" }, { status: 400 });
    }

    const db = getDb();
    try {
      db.exec("BEGIN IMMEDIATE");
      const result = db.prepare("DELETE FROM capabilities WHERE id = ?").run(body.id);
      const changes = result.changes;
      db.exec("COMMIT");
      if (changes > 0) {
        return NextResponse.json({ ok: true });
      } else {
        return NextResponse.json({ error: "Capability not found" }, { status: 404 });
      }
    } catch (error) {
      db.exec("ROLLBACK");
      console.error("Failed to unassign capability:", error);
      return NextResponse.json({ error: "Failed to unassign capability" }, { status: 500 });
    }
  }

  return NextResponse.json({ error: "Unknown method" }, { status: 400 });
}