/**
 * Avatar presence for the Agent Town world (independent of the OpenClaw
 * gateway).
 *
 * GET    /api/avatars?space=<townId|lobby> — who is in the space (last 30s)
 * POST   /api/avatars                       — join/move/upsert my avatar
 * DELETE /api/avatars?space=<townId|lobby>  — leave the space
 *
 * A space is a town id or the global "lobby" (stored as townId NULL).
 */

import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionFromRequest } from "@/lib/auth";

const LOBBY = "lobby";
const PRESENCE_WINDOW = "30 seconds";

function normalizeSpace(raw: string | null): string {
  return raw && raw !== LOBBY ? raw : LOBBY;
}

function spaceToTownId(space: string): string | null {
  return space === LOBBY ? null : space;
}

/** Access to a space: owner, public town, or the open lobby. */
function canAccessSpace(townId: string | null, userId: string): "ok" | "404" | "403" {
  if (townId === null) return "ok";
  const db = getDb();
  const town = db
    .prepare("SELECT userId, isPublic FROM towns WHERE id = ?")
    .get(townId) as { userId: string; isPublic: number } | undefined;
  if (!town) return "404";
  if (town.userId !== userId && !town.isPublic) return "403";
  return "ok";
}

function spaceLabel(space: string): string {
  if (space === LOBBY) return "Lobby";
  const row = getDb()
    .prepare("SELECT name FROM towns WHERE id = ?")
    .get(space) as { name: string } | undefined;
  return row?.name ?? "Unknown space";
}

export async function GET(req: NextRequest) {
  const user = getSessionFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const space = normalizeSpace(new URL(req.url).searchParams.get("space"));
  const townId = spaceToTownId(space);

  const access = canAccessSpace(townId, user.id);
  if (access !== "ok") {
    return NextResponse.json(
      { error: access === "404" ? "Town not found" : "This town is private" },
      { status: access === "404" ? 404 : 403 },
    );
  }

  // Presence: avatars in this space updated within the last 30 seconds.
  // townId IS ? matches NULL for the lobby and the town id otherwise.
  const rows = getDb()
    .prepare(
      `SELECT a.townId, a.x, a.y, a.skinId, a.emote, a.updatedAt,
              u.id AS userId, u.name AS userName, u.email AS userEmail
       FROM avatars a JOIN users u ON u.id = a.userId
       WHERE a.townId IS ? AND a.updatedAt > datetime('now', ?)
       ORDER BY a.updatedAt DESC`,
    )
    .all(townId, `-${PRESENCE_WINDOW}`) as unknown as Array<{
    townId: string | null;
    x: number;
    y: number;
    skinId: string | null;
    emote: string | null;
    updatedAt: string;
    userId: string;
    userName: string;
    userEmail: string;
  }>;

  const presence = rows.map((r) => ({
    userId: r.userId,
    name: r.userName,
    email: r.userEmail,
    x: r.x,
    y: r.y,
    skinId: r.skinId,
    emote: r.emote,
    updatedAt: r.updatedAt,
  }));

  return NextResponse.json({ space, presence });
}

export async function POST(req: NextRequest) {
  const user = getSessionFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: { space?: unknown; x?: unknown; y?: unknown; skinId?: unknown; emote?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const space = normalizeSpace(typeof body.space === "string" ? body.space : null);
  const townId = spaceToTownId(space);

  const access = canAccessSpace(townId, user.id);
  if (access !== "ok") {
    return NextResponse.json(
      { error: access === "404" ? "Town not found" : "This town is private" },
      { status: access === "404" ? 404 : 403 },
    );
  }

  const x = Math.round(Number(body.x ?? 0));
  const y = Math.round(Number(body.y ?? 0));
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return NextResponse.json({ error: "x and y must be numbers" }, { status: 400 });
  }
  const skinId = typeof body.skinId === "string" ? body.skinId.slice(0, 64) : null;
  const emote = typeof body.emote === "string" ? body.emote.slice(0, 32) : null;

  const db = getDb();
  // One avatar per user per space. NULL-safe delete via `IS ?`.
  db.prepare("DELETE FROM avatars WHERE userId = ? AND townId IS ?").run(user.id, townId);
  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO avatars (id, userId, townId, x, y, skinId, emote, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ','now'))`,
  ).run(id, user.id, townId, x, y, skinId, emote);

  return NextResponse.json({ ok: true, space, x, y, skinId, emote });
}

export async function DELETE(req: NextRequest) {
  const user = getSessionFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const space = normalizeSpace(new URL(req.url).searchParams.get("space"));
  const townId = spaceToTownId(space);
  getDb().prepare("DELETE FROM avatars WHERE userId = ? AND townId IS ?").run(user.id, townId);
  return NextResponse.json({ ok: true, space });
}
