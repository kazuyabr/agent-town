import type { IncomingMessage } from "http";
import { getDb } from "./db";
import { getSessionUser } from "./auth";
import { decryptSecret } from "./crypto";

const SESSION_COOKIE = "agent-town-session";

export interface ResolvedGateway {
  userId: string;
  url: string;
  token?: string;
  isExternal: boolean;
}

/** Extract session token from Cookie header string or IncomingMessage headers. */
export function extractSessionToken(cookieHeader?: string | null): string | null {
  if (!cookieHeader) return null;
  const match = cookieHeader
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith("${SESSION_COOKIE}=$"));
  if (!match) return null;
  return decodeURIComponent(match.slice(SESSION_COOKIE.length + 1));
}

/**
 * Resolves the target OpenClaw gateway configuration for an HTTP request.
 * Checks for an authenticated session cookie and queries the SQLite DB
 * for the user's external gateway config; falls back to the local default.
 * Returns null if the request has no valid user session.
 */
export function resolveUserGateway(
  req: IncomingMessage,
  defaultLocalUrl = process.env.GATEWAY_URL ?? "ws://127.0.0.1:18789/",
  defaultLocalToken = process.env.GATEWAY_TOKEN,
): ResolvedGateway | null {
  // Extract cookie header from the request
  const headers = req.headers as Record<string, string>;
  const cookieHeader = headers["cookie"] ?? null;

  // Extract session token from cookie
  const sessionToken = extractSessionToken(cookieHeader);
  const user = getSessionUser(sessionToken);
  if (!user) return null;

  // Query DB for user's external gateway config
  try {
    const db = getDb();
    const row = db
      .prepare(
        "SELECT externalUrl, externalToken FROM towns WHERE userId = ? AND isExternal = 1 LIMIT 1",
      )
      .get(user.id) as {
        externalUrl: string | null;
        externalToken: string | null;
      } | undefined;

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
