/**
 * Tests for the auth + towns foundation (Phase 1: Q8/Q12/Q14/Q25).
 *
 * Uses an isolated temp DB (AGENT_TOWN_DB_DIR) per run so tests never
 * touch real user data.
 */

import { beforeAll, beforeEach, afterAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const testDir = fs.mkdtempSync(path.join(os.tmpdir(), "agent-town-auth-"));
process.env.AGENT_TOWN_DB_DIR = testDir;

// Import after env var so the singleton picks up the temp dir
import {
  authenticate,
  createUser,
  createSession,
  destroySession,
  getSessionFromRequest,
  getSessionUser,
} from "../auth";
import { closeDb, getDb } from "../db";

let emailSeq = 0;

function uniqueEmail(): string {
  return `user-${Date.now()}-${++emailSeq}@test.local`;
}

function requestWithCookie(token: string): Request {
  return new Request("http://localhost/api/test", {
    headers: { cookie: `agent-town-session=${encodeURIComponent(token)}` },
  });
}

beforeAll(() => {
  // Force schema creation on the temp DB
  getDb();
});

beforeEach(() => {
  // Clean tables between tests but keep the schema
  const db = getDb();
  db.exec(
    "DELETE FROM task_history; DELETE FROM crew_profiles; DELETE FROM towns; DELETE FROM sessions; DELETE FROM users; DELETE FROM accounts;",
  );
});

describe("createUser", () => {
  it("creates a user with hashed password", () => {
    const email = uniqueEmail();
    const user = createUser(email, "password123", "Alice");
    expect("error" in user).toBe(false);
    if (!("error" in user)) {
      expect(user.email).toBe(email);
      expect(user.role).toBe("user");
      expect((user as { passwordHash?: string }).passwordHash).toBeUndefined();
      const membership = getDb()
        .prepare(
          `SELECT m.role, a.planId
           FROM memberships m JOIN accounts a ON a.id = m.accountId
           WHERE m.userId = ?`,
        )
        .get(user.id);
      expect(membership).toEqual({ role: "owner", planId: "plan-legacy" });
    }
  });

  it("rejects invalid email", () => {
    const result = createUser("not-an-email", "password123", "X");
    expect("error" in result).toBe(true);
  });

  it("rejects short passwords", () => {
    const result = createUser(uniqueEmail(), "short", "X");
    expect("error" in result).toBe(true);
  });

  it("rejects duplicate email", () => {
    const email = uniqueEmail();
    expect("error" in createUser(email, "password123", "A")).toBe(false);
    const again = createUser(email, "password456", "B");
    expect("error" in again).toBe(true);
  });
});

describe("authenticate", () => {
  it("succeeds with correct credentials", () => {
    const email = uniqueEmail();
    createUser(email, "password123", "Alice");
    const result = authenticate(email, "password123");
    expect("error" in result).toBe(false);
  });

  it("fails with wrong password", () => {
    const email = uniqueEmail();
    createUser(email, "password123", "Alice");
    const result = authenticate(email, "wrong-password");
    expect("error" in result).toBe(true);
  });

  it("is case-insensitive on email", () => {
    const email = uniqueEmail();
    createUser(email, "password123", "Alice");
    const result = authenticate(email.toUpperCase(), "password123");
    expect("error" in result).toBe(false);
  });
});

describe("sessions", () => {
  it("round-trips a session", () => {
    const email = uniqueEmail();
    const created = createUser(email, "password123", "Alice");
    if ("error" in created) throw new Error("setup failed");

    const { token } = createSession(created.id);
    const fromRequest = getSessionFromRequest(requestWithCookie(token));
    expect(fromRequest).not.toBeNull();
    expect(fromRequest?.email).toBe(email);
  });

  it("returns null for unknown token", () => {
    expect(getSessionUser("nope")).toBeNull();
    expect(getSessionFromRequest(requestWithCookie("nope"))).toBeNull();
  });

  it("returns null without cookie", () => {
    expect(getSessionFromRequest(new Request("http://localhost/"))).toBeNull();
  });

  it("destroys a session", () => {
    const email = uniqueEmail();
    const created = createUser(email, "password123", "Alice");
    if ("error" in created) throw new Error("setup failed");

    const { token } = createSession(created.id);
    expect(getSessionUser(token)).not.toBeNull();
    destroySession(token);
    expect(getSessionUser(token)).toBeNull();
  });
});

describe("towns schema (Q25)", () => {
  it("enforces unique (userId, slug)", () => {
    const email = uniqueEmail();
    const created = createUser(email, "password123", "Alice");
    if ("error" in created) throw new Error("setup failed");

    const db = getDb();
    const insert = db.prepare(
      "INSERT INTO towns (id, userId, slug, name, segment) VALUES (?, ?, ?, ?, ?)",
    );
    insert.run("t1", created.id, "jogatinando-vendas", "Jogatinando", "vendas");
    expect(() =>
      insert.run("t2", created.id, "jogatinando-vendas", "Jogatinando", "vendas"),
    ).toThrow();
  });

  it("cascades town deletion to crew profiles", () => {
    const email = uniqueEmail();
    const created = createUser(email, "password123", "Alice");
    if ("error" in created) throw new Error("setup failed");

    const db = getDb();
    db.prepare("INSERT INTO towns (id, userId, slug, name, segment) VALUES (?, ?, ?, ?, ?)").run(
      "t-del",
      created.id,
      "acme-tech",
      "Acme",
      "tech",
    );
    db.prepare("INSERT INTO crew_profiles (id, townId, seatId, roleTitle) VALUES (?, ?, ?, ?)").run(
      "c1",
      "t-del",
      "seat-1",
      "Engineer",
    );
    expect(
      db.prepare("SELECT COUNT(*) AS n FROM crew_profiles WHERE townId = 't-del'").get() as {
        n: number;
      },
    ).toMatchObject({ n: 1 });

    db.prepare("DELETE FROM towns WHERE id = 't-del'").run();
    expect(
      db.prepare("SELECT COUNT(*) AS n FROM crew_profiles WHERE townId = 't-del'").get() as {
        n: number;
      },
    ).toMatchObject({ n: 0 });
  });
});

afterAll(() => {
  closeDb();
  fs.rmSync(testDir, { recursive: true, force: true });
});
