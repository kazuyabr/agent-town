/**
 * Per-user external OpenClaw gateway configuration (Q10).
 *
 * GET  /api/gateway-config — returns the user's config (token masked)
 * POST /api/gateway-config — saves config (token encrypted at rest via lib/crypto)
 * DELETE /api/gateway-config — clears external config (back to local mode)
 *
 * POST body: { url: string, token?: string }
 * The URL must be a ws:// or wss:// endpoint.
 */

import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { getDb } from "@/lib/db";
import { getSessionFromRequest } from "@/lib/auth";
import { encryptSecret, decryptSecret } from "@/lib/crypto";

function maskToken(stored: string | null): string | null {
  if (!stored) return null;
  const plain = decryptSecret(stored);
  if (!plain) return null;
  if (plain.length <= 6) return "•••";
  return `${plain.slice(0, 3)}•••${plain.slice(-3)}`;
}

export async function GET(req: Request) {
  const user = getSessionFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = getDb();
  const row = db
    .prepare("SELECT externalUrl, externalToken FROM towns WHERE userId = ? AND isExternal = 1 LIMIT 1")
    .get(user.id) as { externalUrl: string | null; externalToken: string | null } | undefined;

  if (!row) return NextResponse.json({ config: null });

  return NextResponse.json({
    config: {
      url: row.externalUrl,
      hasToken: Boolean(row.externalToken),
      tokenMask: maskToken(row.externalToken),
    },
  });
}

export async function POST(req: Request) {
  const user = getSessionFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { url, token } = await req.json();
    const gatewayUrl = String(url ?? "").trim();

    // Validate ws/wss URL
    let normalized: string;
    try {
      const parsed = new URL(gatewayUrl);
      if (parsed.protocol === "ws:" || parsed.protocol === "wss:") {
        normalized = gatewayUrl;
      } else if (/^[\w.-]+(:\d+)?(\/.*)?$/.test(gatewayUrl)) {
        normalized = `ws://${gatewayUrl}${gatewayUrl.endsWith("/") ? "" : "/"}`;
      } else {
        return NextResponse.json({ error: "URL must be ws://host:port or host:port" }, { status: 400 });
      }
    } catch {
      return NextResponse.json({ error: "Invalid gateway URL" }, { status: 400 });
    }

    const db = getDb();

    // One external config per user: stored on the user's external town row,
    // creating a marker town if none exists yet.
    let town = db
      .prepare("SELECT id FROM towns WHERE userId = ? AND isExternal = 1 LIMIT 1")
      .get(user.id) as { id: string } | undefined;

    if (!town) {
      const id = crypto.randomUUID();
      db.prepare(
        `INSERT INTO towns (id, userId, slug, name, segment, isExternal, externalUrl, externalToken)
         VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
      ).run(id, user.id, "external", "External OpenClaw", "external", normalized, token ? encryptSecret(String(token)) : null);
      town = { id };
    } else {
      db.prepare("UPDATE towns SET externalUrl = ?, externalToken = ? WHERE id = ?").run(
        normalized,
        token ? encryptSecret(String(token)) : null,
        town.id,
      );
    }

    return NextResponse.json({ ok: true, url: normalized });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const user = getSessionFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = getDb();
  db.prepare("UPDATE towns SET externalUrl = NULL, externalToken = NULL, isExternal = 0 WHERE userId = ? AND isExternal = 1").run(user.id);
  return NextResponse.json({ ok: true });
}
