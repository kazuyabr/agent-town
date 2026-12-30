/**
 * Custom credentials auth (Q8-b adjusted: Auth.js was deferred — this project
 * runs a custom server.ts, and next-auth's App Router route handlers assume the
 * Next default server. A minimal signed-cookie session keeps the same guarantees:
 * httpOnly cookie, hashed password, server-side session table.)
 *
 * Guarantees:
 * - Passwords hashed with bcrypt (bcryptjs)
 * - Session id: 32 random bytes (base64url), stored server-side with expiry
 * - Cookie: httpOnly, sameSite=lax, secure in production
 */

import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { getDb } from "./db";

const SESSION_COOKIE = "agent-town-session";
const SESSION_TTL_DAYS = 30;

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: "user" | "admin";
}

export function sessionCookieName(): string {
  return SESSION_COOKIE;
}

function sessionExpiry(): string {
  return new Date(Date.now() + SESSION_TTL_DAYS * 86_400_000).toISOString();
}

export function hashPassword(password: string): string {
  return bcrypt.hashSync(password, 10);
}

export function verifyPassword(password: string, hash: string): boolean {
  try {
    return bcrypt.compareSync(password, hash);
  } catch {
    return false;
  }
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function createUser(
  email: string,
  password: string,
  name: string,
  role: "user" | "admin" = "user",
): SessionUser | { error: string } {
  if (!isValidEmail(email)) return { error: "Invalid email" };
  if (password.length < 8) return { error: "Password must be at least 8 characters" };

  const db = getDb();
  const normalizedEmail = email.trim().toLowerCase();
  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(normalizedEmail);
  if (existing) return { error: "Email already registered" };

  const id = crypto.randomUUID();
  const displayName = name.trim();
  const accountId = crypto.randomUUID();
  const passwordHash = hashPassword(password);
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(
      "INSERT INTO users (id, email, name, passwordHash, role) VALUES (?, ?, ?, ?, ?)",
    ).run(id, normalizedEmail, displayName, passwordHash, role);
    db.prepare("INSERT INTO accounts (id, name, planId) VALUES (?, ?, ?)").run(
      accountId,
      `${displayName || normalizedEmail.split("@")[0]}'s Company`,
      "plan-legacy",
    );
    db.prepare("INSERT INTO memberships (userId, accountId, role) VALUES (?, ?, 'owner')").run(
      id,
      accountId,
    );
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    const message = error instanceof Error ? error.message : "";
    if (message.includes("UNIQUE constraint failed: users.email")) {
      return { error: "Email already registered" };
    }
    throw error;
  }

  return { id, email: normalizedEmail, name: displayName, role };
}

export function authenticate(email: string, password: string): SessionUser | { error: string } {
  const db = getDb();
  const row = db
    .prepare("SELECT id, email, name, passwordHash, role FROM users WHERE email = ?")
    .get(email.trim().toLowerCase()) as
    | { id: string; email: string; name: string; passwordHash: string; role: "user" | "admin" }
    | undefined;
  if (!row || !verifyPassword(password, row.passwordHash)) {
    return { error: "Invalid email or password" };
  }
  return { id: row.id, email: row.email, name: row.name, role: row.role };
}

export function createSession(userId: string): { token: string; expiresAt: string } {
  const db = getDb();
  const token = crypto.randomBytes(32).toString("base64url");
  const expiresAt = sessionExpiry();
  db.prepare("INSERT INTO sessions (id, userId, expiresAt) VALUES (?, ?, ?)").run(
    token,
    userId,
    expiresAt,
  );
  return { token, expiresAt };
}

export function getSessionUser(token: string | undefined | null): SessionUser | null {
  if (!token) return null;
  const db = getDb();
  const row = db
    .prepare(
      `SELECT u.id, u.email, u.name, u.role, s.expiresAt
       FROM sessions s JOIN users u ON u.id = s.userId
       WHERE s.id = ?`,
    )
    .get(token) as
    | { id: string; email: string; name: string; role: "user" | "admin"; expiresAt: string }
    | undefined;
  if (!row) return null;
  if (new Date(row.expiresAt).getTime() < Date.now()) {
    db.prepare("DELETE FROM sessions WHERE id = ?").run(token);
    return null;
  }
  return { id: row.id, email: row.email, name: row.name, role: row.role };
}

export function destroySession(token: string | undefined | null): void {
  if (!token) return;
  getDb().prepare("DELETE FROM sessions WHERE id = ?").run(token);
}

/** Route guard helper: extract session from a Request's Cookie header. */
export function getSessionFromRequest(req: Request): SessionUser | null {
  const cookie = req.headers.get("cookie") ?? "";
  const match = cookie
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${SESSION_COOKIE}=`));
  if (!match) return null;
  return getSessionUser(decodeURIComponent(match.slice(SESSION_COOKIE.length + 1)));
}

/** Check if a session user has global Admin role. */
export function isAdmin(user: SessionUser): boolean {
  return user.role === "admin";
}
