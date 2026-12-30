import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionFromRequest } from "@/lib/auth";

export async function DELETE(req: Request, { params }: { params: Promise<{ townId: string }> }) {
  const user = getSessionFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { townId } = await params;
  const db = getDb();
  const town = db
    .prepare("SELECT id FROM towns WHERE id = ? AND userId = ? AND isExternal = 0")
    .get(townId, user.id);
  if (!town) return NextResponse.json({ error: "Town not found" }, { status: 404 });

  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("DELETE FROM avatars WHERE townId = ?").run(townId);
    db.prepare("DELETE FROM chat_messages WHERE townId = ?").run(townId);
    db.prepare("DELETE FROM towns WHERE id = ? AND userId = ? AND isExternal = 0").run(
      townId,
      user.id,
    );
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  return NextResponse.json({ ok: true });
}
