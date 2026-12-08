/**
 * Per-user external OpenClaw gateway configuration (Q10).
 *
 * GET  /api/gateway-config — returns the user's config (token masked)
 * POST /api/gateway-config — saves config (token encrypted at rest via lib/crypto);
 *                           omitting/empty token preserves the stored one
 * DELETE /api/gateway-config — clears external config (back to local mode)
 *
 * POST body: { url: string, token?: string }
 * The URL must be a ws:// or wss:// endpoint (host:port shorthand accepted).
 */

import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionFromRequest } from "@/lib/auth";
import { decryptSecret } from "@/lib/crypto";
import {
  normalizeGatewayUrl,
  upsertExternalGateway,
  clearExternalGateway,
} from "@/lib/gateway-external";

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

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const record = (typeof body === "object" && body !== null ? body : {}) as {
    url?: unknown;
    token?: unknown;
  };
  const normalized = normalizeGatewayUrl(record.url);
  if (!normalized) {
    return NextResponse.json(
      { error: "URL is required (ws://host:port, wss://host:port, or host:port)" },
      { status: 400 },
    );
  }

  const token =
    record.token === undefined
      ? undefined
      : String(record.token ?? "").trim() || undefined;

  try {
    const result = upsertExternalGateway(getDb(), user.id, normalized, token);
    return NextResponse.json({ ok: true, url: result.url, hasToken: result.hasToken });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const user = getSessionFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  clearExternalGateway(getDb(), user.id);
  return NextResponse.json({ ok: true });
}
