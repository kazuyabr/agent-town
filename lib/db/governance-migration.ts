import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

const GOVERNANCE_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS plans (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  deactivatedAt TEXT,
  createdAt     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS accounts (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  planId        TEXT REFERENCES plans(id),
  createdAt     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS memberships (
  userId        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  accountId     TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  role          TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner','admin','member')),
  createdAt     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (userId, accountId)
);
CREATE INDEX IF NOT EXISTS idx_memberships_account ON memberships(accountId);

CREATE TABLE IF NOT EXISTS plan_entitlements (
  planId        TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  capability    TEXT NOT NULL,
  limitValue    INTEGER CHECK (limitValue IS NULL OR limitValue >= 0),
  PRIMARY KEY (planId, capability)
);

CREATE TABLE IF NOT EXISTS account_exceptions (
  id            TEXT PRIMARY KEY,
  accountId     TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  capability    TEXT NOT NULL,
  expiresAt     TEXT NOT NULL,
  reason        TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  createdAt     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_account_exceptions_active
  ON account_exceptions(accountId, expiresAt);

CREATE TABLE IF NOT EXISTS feature_rollouts (
  featureKey    TEXT PRIMARY KEY,
  stage         TEXT NOT NULL DEFAULT 'internal'
                CHECK (stage IN ('internal','beta','public')),
  updatedAt     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS feature_rollout_accounts (
  featureKey    TEXT NOT NULL REFERENCES feature_rollouts(featureKey) ON DELETE CASCADE,
  accountId     TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  PRIMARY KEY (featureKey, accountId)
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id              TEXT PRIMARY KEY,
  actorId         TEXT NOT NULL REFERENCES users(id),
  targetAccountId TEXT,
  action          TEXT NOT NULL,
  reason          TEXT,
  beforeValue     TEXT,
  afterValue      TEXT,
  createdAt       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(createdAt);

CREATE TRIGGER IF NOT EXISTS audit_logs_no_update
BEFORE UPDATE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'audit logs are append-only');
END;

CREATE TRIGGER IF NOT EXISTS audit_logs_no_delete
BEFORE DELETE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'audit logs are append-only');
END;
`;

const LEGACY_PLAN_ID = "plan-legacy";
const LEGACY_CAPABILITIES = [
  "towns",
  "public_towns",
  "external_gateways",
  "crew_profiles",
  "avatars",
  "chat",
] as const;

function tableColumns(db: DatabaseSync, table: string): Set<string> {
  return new Set(
    (db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>).map(
      (row) => row.name,
    ),
  );
}

function migrateTownColumns(db: DatabaseSync): void {
  const columns = tableColumns(db, "towns");
  if (!columns.has("isPublic")) {
    db.exec("ALTER TABLE towns ADD COLUMN isPublic INTEGER NOT NULL DEFAULT 0");
  }
  if (!columns.has("maxCapacity")) {
    db.exec("ALTER TABLE towns ADD COLUMN maxCapacity INTEGER NOT NULL DEFAULT 0");
  }
  if (!columns.has("accountId")) {
    db.exec(
      "ALTER TABLE towns ADD COLUMN accountId TEXT REFERENCES accounts(id) ON DELETE SET NULL",
    );
  }
}

export function migrateGovernance(db: DatabaseSync): void {
  const currentVersion = (db.prepare("PRAGMA user_version").get() as { user_version: number })
    .user_version;
  if (currentVersion >= 1) return;

  db.exec("BEGIN IMMEDIATE");
  try {
    db.exec(GOVERNANCE_SCHEMA_SQL);
    migrateTownColumns(db);

    db.prepare("INSERT OR IGNORE INTO plans (id, name) VALUES (?, ?)").run(
      LEGACY_PLAN_ID,
      "Legacy",
    );

    const insertEntitlement = db.prepare(
      "INSERT OR IGNORE INTO plan_entitlements (planId, capability) VALUES (?, ?)",
    );
    for (const capability of LEGACY_CAPABILITIES) {
      insertEntitlement.run(LEGACY_PLAN_ID, capability);
    }

    const users = db
      .prepare(
        `SELECT u.id, u.name, u.email
         FROM users u
         WHERE NOT EXISTS (
           SELECT 1 FROM memberships m WHERE m.userId = u.id
         )
         ORDER BY u.id`,
      )
      .all() as Array<{ id: string; name: string; email: string }>;

    const insertAccount = db.prepare("INSERT INTO accounts (id, name, planId) VALUES (?, ?, ?)");
    const insertMembership = db.prepare(
      "INSERT INTO memberships (userId, accountId, role) VALUES (?, ?, 'owner')",
    );
    const assignTowns = db.prepare(
      "UPDATE towns SET accountId = ? WHERE userId = ? AND accountId IS NULL",
    );

    for (const user of users) {
      const accountId = crypto.randomUUID();
      const companyName = user.name.trim() || user.email.split("@")[0];
      insertAccount.run(accountId, `${companyName}'s Company`, LEGACY_PLAN_ID);
      insertMembership.run(user.id, accountId);
      assignTowns.run(accountId, user.id);
    }

    db.prepare("UPDATE accounts SET planId = ? WHERE planId IS NULL").run(LEGACY_PLAN_ID);

    const invalidTown = db
      .prepare(
        `SELECT t.id
         FROM towns t
         WHERE t.accountId IS NULL
            OR NOT EXISTS (
              SELECT 1 FROM memberships m
              WHERE m.userId = t.userId AND m.accountId = t.accountId
            )
         LIMIT 1`,
      )
      .get();
    if (invalidTown) {
      throw new Error("Governance migration found a town without a matching account membership");
    }

    const userWithoutMembership = db
      .prepare(
        `SELECT u.id
         FROM users u
         WHERE NOT EXISTS (
           SELECT 1 FROM memberships m WHERE m.userId = u.id
         )
         LIMIT 1`,
      )
      .get();
    if (userWithoutMembership) {
      throw new Error("Governance migration found a user without an account membership");
    }

    db.exec("PRAGMA user_version = 1");
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function rollbackGovernanceForTests(db: DatabaseSync): void {
  const currentVersion = (db.prepare("PRAGMA user_version").get() as { user_version: number })
    .user_version;
  if (currentVersion < 1) return;

  db.exec("BEGIN IMMEDIATE");
  try {
    if (tableColumns(db, "towns").has("accountId")) {
      db.exec("ALTER TABLE towns DROP COLUMN accountId");
    }

    db.exec(`
      DROP TABLE IF EXISTS feature_rollout_accounts;
      DROP TABLE IF EXISTS feature_rollouts;
      DROP TABLE IF EXISTS audit_logs;
      DROP TABLE IF EXISTS account_exceptions;
      DROP TABLE IF EXISTS plan_entitlements;
      DROP TABLE IF EXISTS memberships;
      DROP TABLE IF EXISTS accounts;
      DROP TABLE IF EXISTS plans;
      PRAGMA user_version = 0;
    `);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
