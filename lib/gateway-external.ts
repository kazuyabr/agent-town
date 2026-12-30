/**
 * Per-user external OpenClaw gateway config (towns row with isExternal = 1).
 *
 * The token is encrypted at rest (lib/crypto). Saving a new URL without a
 * token preserves the previously stored token — only DELETE clears it.
 */

import type { DatabaseSync } from "node:sqlite";
import { encryptSecret, decryptSecret } from "./crypto";

/** Minimal db surface — lets unit tests pass a fake. */
export interface ExternalGatewayDb {
  prepare(sql: string): {
    get(...args: unknown[]): unknown;
    run(...args: unknown[]): unknown;
  };
}

/**
 * Normalizes a gateway address to a ws:// or wss:// URL.
 * Accepts full URLs, "host:port", and bare "host". Returns null when invalid.
 */
export function normalizeGatewayUrl(raw: unknown): string | null {
  const input = String(raw ?? "").trim();
  if (!input) return null;

  try {
    const parsed = new URL(input);
    if (parsed.protocol === "ws:" || parsed.protocol === "wss:") return input;
    if (parsed.protocol === "http:") return `ws://${input.slice("http://".length)}`;
    if (parsed.protocol === "https:") return `wss://${input.slice("https://".length)}`;
  } catch {
    // Fall through to host:port shorthand
  }

  if (!/^[\w.-]+(:\d+)?(\/.*)?$/.test(input)) return null;
  return `ws://${input}${input.endsWith("/") ? "" : "/"}`;
}

interface TownRow {
  id: string;
  externalUrl: string | null;
  externalToken: string | null;
}

function getTownRow(db: ExternalGatewayDb, userId: string): TownRow | null {
  const row = db
    .prepare(
      "SELECT id, externalUrl, externalToken FROM towns WHERE userId = ? AND isExternal = 1 LIMIT 1",
    )
    .get(userId) as TownRow | undefined;
  return row ?? null;
}

/**
 * Saves the user's external gateway config.
 * - token undefined/empty → the encrypted token stored previously is kept.
 * - token provided → re-encrypted and stored.
 * Creates the marker town row when none exists.
 */
export function upsertExternalGateway(
  db: ExternalGatewayDb,
  userId: string,
  url: string,
  token?: string,
): { url: string; hasToken: boolean } {
  const normalized = normalizeGatewayUrl(url);
  if (!normalized) throw new Error("Invalid gateway URL");

  const trimmed = token?.trim() ?? "";
  const town = getTownRow(db, userId);

  if (!town) {
    const membership = db
      .prepare(
        "SELECT accountId FROM memberships WHERE userId = ? ORDER BY role = 'owner' DESC LIMIT 1",
      )
      .get(userId) as { accountId: string } | undefined;
    if (!membership) throw new Error("User has no account membership");

    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO towns (id, userId, accountId, slug, name, segment, isExternal, externalUrl, externalToken)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    ).run(
      id,
      userId,
      membership.accountId,
      "external",
      "External OpenClaw",
      "external",
      normalized,
      trimmed ? encryptSecret(trimmed) : null,
    );
    return { url: normalized, hasToken: Boolean(trimmed) };
  }

  const nextToken = trimmed ? encryptSecret(trimmed) : town.externalToken;
  db.prepare("UPDATE towns SET externalUrl = ?, externalToken = ? WHERE id = ?").run(
    normalized,
    nextToken,
    town.id,
  );
  return { url: normalized, hasToken: Boolean(nextToken) };
}

/** Clears the user's external config — back to local default mode. */
export function clearExternalGateway(db: ExternalGatewayDb, userId: string): void {
  db.prepare(
    "UPDATE towns SET externalUrl = NULL, externalToken = NULL, isExternal = 0 WHERE userId = ? AND isExternal = 1",
  ).run(userId);
}

/**
 * Reads the user's external gateway config with the decrypted token.
 * Returns null when the user has no external config yet.
 */
export function resolveExternalGateway(
  db: ExternalGatewayDb,
  userId: string,
): { url: string; token?: string } | null {
  const row = getTownRow(db, userId);
  if (!row?.externalUrl) return null;
  const token = row.externalToken ? decryptSecret(row.externalToken) : undefined;
  return { url: row.externalUrl, token: token ?? undefined };
}

/** Type re-export for callers that need the full node:sqlite handle. */
export type GatewayDb = ExternalGatewayDb | DatabaseSync;
