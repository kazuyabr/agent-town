/**
 * Local chat endpoints for the Agent Town world.
 * Town-scoped chat (townId) and global lobby (no townId).
 */

import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionFromRequest } from "@/lib/auth";

const LOBBY = "lobby";

function normalizeTownId(raw: string | null): string {
  return raw && raw !== LOBBY ? raw : LOBBY;
}

/** Read access to a space: owner, public town, or the lobby (open to all). */
function canAccessSpace(townId: string, userId: string): "ok" | "404" | "403" {
  if (townId === LOBBY) return "ok";
  const db = getDb();
  const town = db
    .prepare("SELECT userId, isPublic FROM towns WHERE id = ?")
    .get(townId) as { userId: string; isPublic: number } | undefined;
  if (!town) return "404";
  if (town.userId !== userId && !town.isPublic) return "403";
  return "ok";
}

function spaceLabel(townId: string): string {
  if (townId === LOBBY) return "Lobby";
  const db = getDb();
  const row = db
    .prepare("SELECT name FROM towns WHERE id = ?")
    .get(townId) as { name: string } | undefined;
  return row?.name ?? "Unknown space";
}

export async function GET(req: NextRequest) {
  const user = getSessionFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const url = new URL(req.url);
  const townId = normalizeTownId(url.searchParams.get("townId"));

  const access = canAccessSpace(townId, user.id);
  if (access !== "ok") {
    return NextResponse.json(
      { error: access === "404" ? "Town not found" : "This town is private" },
      { status: access === "404" ? 404 : 403 },
    );
  }

  const limitRaw = Number(url.searchParams.get("limit") ?? 50);
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.trunc(limitRaw), 1), 100) : 50;
  const before = url.searchParams.get("before");

  const db = getDb();
  const base = db.prepare(
    `SELECT m.id, m.content, m.createdAt,
            u.id AS senderId, u.name AS senderName, u.email AS senderEmail
     FROM chat_messages m JOIN users u ON u.id = m.senderId
     WHERE m.townId = ? ${before ? "AND m.createdAt < ?" : ""}
     ORDER BY m.createdAt DESC, m.id DESC
     LIMIT ?`,
  );

  const rows = (
    before
      ? base.all(townId, before, limit)
      : base.all(townId, limit)
  ) as unknown as Array<{
    id: string;
    content: string;
    createdAt: string;
    senderId: string;
    senderName: string;
    senderEmail: string;
  }>;

  const messages = rows.map((row) => ({
    id: row.id,
    spaceId: townId,
    space: spaceLabel(townId),
    sender: { id: row.senderId, name: row.senderName, email: row.senderEmail },
    content: String(row.content),
    createdAt: String(row.createdAt),
  }));

  return NextResponse.json({ space: townId, messages });
}

export async function POST(req: NextRequest) {
  const user = getSessionFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: { content?: unknown; townId?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const content = typeof body.content === "string" ? body.content.trim() : "";
  if (!content) {
    return NextResponse.json({ error: "Message content is required" }, { status: 400 });
  }
  if (content.length > 2000) {
    return NextResponse.json({ error: "Message too long (max 2000 characters)" }, { status: 400 });
  }

  const townId = normalizeTownId(typeof body.townId === "string" ? body.townId : null);
  const access = canAccessSpace(townId, user.id);
  if (access !== "ok") {
    return NextResponse.json(
      { error: access === "404" ? "Town not found" : "This town is private" },
      { status: access === "404" ? 404 : 403 },
    );
  }

  const db = getDb();
  const id = crypto.randomUUID();
  db.prepare(
    "INSERT INTO chat_messages (id, senderId, townId, content, createdAt) VALUES (?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ','now'))",
  ).run(id, user.id, townId, content);

  const row = db
    .prepare(
      `SELECT m.id, m.content, m.createdAt, u.id AS senderId, u.name AS senderName, u.email AS senderEmail
       FROM chat_messages m JOIN users u ON u.id = m.senderId WHERE m.id = ?`,
    )
    .get(id) as { id: string; content: string; createdAt: string; senderId: string; senderName: string; senderEmail: string };

  return NextResponse.json(
    {
      message: {
        id: row.id,
        spaceId: townId,
        space: spaceLabel(townId),
        sender: { id: row.senderId, name: row.senderName, email: row.senderEmail },
        content: row.content,
        createdAt: row.createdAt,
      },
    },
    { status: 201 },
  );
}
