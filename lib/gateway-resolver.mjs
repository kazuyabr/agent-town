/**
 * Per-user OpenClaw gateway resolution (ESM mirror of gateway-resolver.ts
 * for the production server where TypeScript is unavailable).
 *
 * Reads the authenticated user's session from the upgrade request cookie,
 * resolves their external gateway config (encrypted token decrypted
 * server-side) or falls back to the local gateway settings.
 */

import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const SESSION_COOKIE = "agent-town-session";
const FORMAT_PREFIX = "v1";

let cachedKey = null;

function getKey() {
  if (cachedKey) return cachedKey;

  const secret = process.env.AGENT_TOWN_SECRET;
  if (secret && secret.length >= 16) {
    cachedKey = crypto.createHash("sha256").update(secret).digest();
    return cachedKey;
  }

  const dir = process.env.AGENT_TOWN_DB_DIR ?? path.join(process.cwd(), ".data");
  fs.mkdirSync(dir, { recursive: true });
  const keyFile = path.join(dir, ".secret-key");
  if (fs.existsSync(keyFile)) {
    cachedKey = Buffer.from(fs.readFileSync(keyFile, "utf8"), "base64");
  } else {
    cachedKey = crypto.randomBytes(32);
    fs.writeFileSync(keyFile, cachedKey.toString("base64"), { mode: 0o600 });
  }
  return cachedKey;
}

function decryptSecret(stored) {
  try {
    const [version, ivB64, tagB64, dataB64] = stored.split(":");
    if (version !== FORMAT_PREFIX || !ivB64 || !tagB64 || !dataB64) return null;
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      getKey(),
      Buffer.from(ivB64, "base64"),
    );
    decipher.setAuthTag(Buffer.from(tagB64, "base64"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, "base64")),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    return null;
  }
}

function getDbPath() {
  const dir = process.env.AGENT_TOWN_DB_DIR ?? path.join(process.cwd(), ".data");
  return path.join(dir, "agent-town.db");
}

function getSessionUserFromToken(token) {
  if (!token) return null;
  let db = null;
  try {
    db = new DatabaseSync(getDbPath(), { readOnly: true });
    const row = db
      .prepare(
        `SELECT u.id, u.email, u.name, u.role, s.expiresAt
         FROM sessions s JOIN users u ON u.id = s.userId
         WHERE s.id = ?`,
      )
      .get(token);
    if (!row) return null;
    if (new Date(row.expiresAt).getTime() < Date.now()) return null;
    return { id: row.id, email: row.email, name: row.name, role: row.role };
  } catch {
    return null;
  } finally {
    try { db?.close(); } catch {}
  }
}

export function extractSessionToken(cookieHeader) {
  if (!cookieHeader) return null;
  const match = cookieHeader
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${SESSION_COOKIE}=`));
  if (!match) return null;
  return decodeURIComponent(match.slice(SESSION_COOKIE.length + 1));
}

/**
 * Resolves the target OpenClaw gateway configuration for a WebSocket
 * upgrade/HTTP request. Returns null when the request has no valid session.
 */
export function resolveUserGateway(
  req,
  defaultLocalUrl = process.env.GATEWAY_URL ?? "ws://127.0.0.1:18789/",
  defaultLocalToken = process.env.GATEWAY_TOKEN,
) {
  let cookieHeader = null;
  const headers = req?.headers;
  if (headers) {
    if (typeof headers.get === "function") {
      cookieHeader = headers.get("cookie");
    } else {
      cookieHeader = headers.cookie ?? null;
    }
  }

  const sessionToken = extractSessionToken(cookieHeader);
  const user = getSessionUserFromToken(sessionToken);
  if (!user) return null;

  try {
    const db = new DatabaseSync(getDbPath(), { readOnly: true });
    const row = db
      .prepare(
        "SELECT externalUrl, externalToken FROM towns WHERE userId = ? AND isExternal = 1 LIMIT 1",
      )
      .get(user.id);
    db.close();

    if (row && row.externalUrl) {
      const decryptedToken = row.externalToken ? decryptSecret(row.externalToken) : undefined;
      return {
        userId: user.id,
        url: row.externalUrl,
        token: decryptedToken ?? undefined,
        isExternal: true,
      };
    }
  } catch {
    // Fall back to local default if DB lookup fails
  }

  return {
    userId: user.id,
    url: defaultLocalUrl,
    token: defaultLocalToken,
    isExternal: false,
  };
}