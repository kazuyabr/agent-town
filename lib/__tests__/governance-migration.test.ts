import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import { migrateGovernance, rollbackGovernanceForTests } from "../db/governance-migration";

const databases: DatabaseSync[] = [];

function createLegacyDatabase(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  databases.push(db);
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL DEFAULT '',
      passwordHash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user','admin')),
      createdAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE TABLE towns (
      id TEXT PRIMARY KEY,
      userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      slug TEXT NOT NULL,
      name TEXT NOT NULL,
      segment TEXT NOT NULL DEFAULT 'general',
      isExternal INTEGER NOT NULL DEFAULT 0,
      externalUrl TEXT,
      externalToken TEXT,
      createdAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      UNIQUE(userId, slug)
    );
    INSERT INTO users (id, email, name, passwordHash, role)
      VALUES ('regular', 'regular@example.test', 'Regular', 'hash', 'user');
    INSERT INTO users (id, email, name, passwordHash, role)
      VALUES ('admin', 'admin@example.test', 'Admin', 'hash', 'admin');
    INSERT INTO towns (id, userId, slug, name)
      VALUES ('office-1', 'regular', 'regular-office', 'Regular Office');
  `);
  return db;
}

afterEach(() => {
  for (const db of databases.splice(0)) db.close();
});

describe("governance migration", () => {
  it("backfills accounts and owners without changing user roles or town ownership", () => {
    const db = createLegacyDatabase();

    migrateGovernance(db);

    const users = db.prepare("SELECT id, role FROM users ORDER BY id").all();
    expect(users).toEqual([
      { id: "admin", role: "admin" },
      { id: "regular", role: "user" },
    ]);

    const ownerMemberships = db
      .prepare("SELECT userId, accountId, role FROM memberships ORDER BY userId")
      .all() as Array<{ userId: string; accountId: string; role: string }>;
    expect(ownerMemberships).toHaveLength(2);
    expect(ownerMemberships.every((membership) => membership.role === "owner")).toBe(true);

    const town = db
      .prepare("SELECT userId, accountId, isPublic, maxCapacity FROM towns WHERE id = ?")
      .get("office-1") as {
      userId: string;
      accountId: string;
      isPublic: number;
      maxCapacity: number;
    };
    expect(town.userId).toBe("regular");
    expect(town.accountId).toBe(
      ownerMemberships.find((membership) => membership.userId === "regular")?.accountId,
    );
    expect(town).toMatchObject({ isPublic: 0, maxCapacity: 0 });

    const account = db
      .prepare(
        `SELECT a.planId, p.name
         FROM accounts a JOIN plans p ON p.id = a.planId
         WHERE a.id = ?`,
      )
      .get(town.accountId);
    expect(account).toEqual({ planId: "plan-legacy", name: "Legacy" });
    expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    expect((db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version).toBe(
      1,
    );
  });

  it("is idempotent and supports an up-down-up round trip on a disposable database", () => {
    const db = createLegacyDatabase();

    migrateGovernance(db);
    const firstAccountCount = (
      db.prepare("SELECT COUNT(*) AS count FROM accounts").get() as { count: number }
    ).count;
    migrateGovernance(db);
    expect(
      (db.prepare("SELECT COUNT(*) AS count FROM accounts").get() as { count: number }).count,
    ).toBe(firstAccountCount);

    rollbackGovernanceForTests(db);
    expect(
      db.prepare("SELECT name FROM sqlite_master WHERE name = 'accounts'").get(),
    ).toBeUndefined();
    expect(
      (db.prepare("PRAGMA table_info(towns)").all() as Array<{ name: string }>).some(
        (column) => column.name === "accountId",
      ),
    ).toBe(false);
    expect((db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version).toBe(
      0,
    );

    migrateGovernance(db);
    expect(db.prepare("SELECT COUNT(*) AS count FROM accounts").get()).toEqual({ count: 2 });
  });

  it("rolls back all schema and data changes when the account backfill fails", () => {
    const db = createLegacyDatabase();
    db.exec(`
      CREATE TABLE accounts (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        planId TEXT,
        createdAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      );
      CREATE TRIGGER reject_account_insert
      BEFORE INSERT ON accounts
      BEGIN
        SELECT RAISE(ABORT, 'forced migration failure');
      END;
    `);

    expect(() => migrateGovernance(db)).toThrow("forced migration failure");
    expect(db.prepare("SELECT name FROM sqlite_master WHERE name = 'plans'").get()).toBeUndefined();
    expect(
      (db.prepare("PRAGMA table_info(towns)").all() as Array<{ name: string }>).some(
        (column) => column.name === "accountId",
      ),
    ).toBe(false);
    expect((db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version).toBe(
      0,
    );
    expect(db.prepare("SELECT COUNT(*) AS count FROM accounts").get()).toEqual({ count: 0 });
  });

  it("makes audit history append-only", () => {
    const db = createLegacyDatabase();
    migrateGovernance(db);
    db.prepare("INSERT INTO audit_logs (id, actorId, action) VALUES (?, ?, ?)").run(
      "audit-1",
      "admin",
      "plan.updated",
    );

    expect(() =>
      db.prepare("UPDATE audit_logs SET action = ? WHERE id = ?").run("changed", "audit-1"),
    ).toThrow("audit logs are append-only");
    expect(() => db.prepare("DELETE FROM audit_logs WHERE id = ?").run("audit-1")).toThrow(
      "audit logs are append-only",
    );
  });
});
