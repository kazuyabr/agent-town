import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import { SCHEMA_SQL } from "../db/schema";
import { migrateGovernance } from "../db/governance-migration";
import { migrateExpansion, rollbackExpansionForTests } from "../db/expansion-migration";

const databases: DatabaseSync[] = [];

function createGovernanceDatabase(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  databases.push(db);
  db.exec(SCHEMA_SQL);
  db.exec(`
    INSERT INTO users (id, email, name, passwordHash, role)
    VALUES ('admin', 'admin@example.test', 'Admin', 'hash', 'admin');
  `);
  migrateGovernance(db);
  return db;
}

function tableNames(db: DatabaseSync): string[] {
  return (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>).map(
    (row) => row.name,
  );
}

afterEach(() => {
  for (const db of databases.splice(0)) db.close();
});

describe("expansion migration", () => {
  it("creates the expansion tables on top of governance and bumps user_version to 5", () => {
    const db = createGovernanceDatabase();

    migrateExpansion(db);

    const names = tableNames(db);
    for (const table of ["companies", "rooms", "agent_registry", "wallets", "ceo_progress"]) {
      expect(names).toContain(table);
    }
    expect(
      (db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version,
    ).toBe(9);

    // governance tables are still intact
    for (const table of ["plans", "accounts", "memberships", "audit_logs"]) {
      expect(names).toContain(table);
    }
  });

  it("is idempotent when run twice on a fresh database", () => {
    const db = createGovernanceDatabase();

    migrateExpansion(db);
    const versionAfterFirst = (db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;
    migrateExpansion(db);
    const versionAfterSecond = (db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;

    expect(versionAfterSecond).toBe(versionAfterFirst);
    expect(versionAfterSecond).toBe(9);
  });

  it("enforces the agent_registry provenance marker with CHECK constraints", () => {
    const db = createGovernanceDatabase();
    migrateExpansion(db);

    db.exec(`
      INSERT INTO towns (id, userId, slug, name) VALUES ('town-1', 'admin', 'admin-town', 'Admin Town');
    `);

    // valid provenance markers
    db.prepare(
      `INSERT INTO agent_registry (id, townId, agentId, source, displayName, role)
       VALUES ('ar-1', 'town-1', 'orchestrator-main', 'openclaw', 'Main Orchestrator', 'orchestrator')`,
    ).run();
    db.prepare(
      `INSERT INTO agent_registry (id, townId, agentId, source, displayName, role)
       VALUES ('ar-2', 'town-1', 'sub-wa', 'frontend', 'WhatsApp Support', 'subagent')`,
    ).run();

    const rows = db.prepare("SELECT source, role FROM agent_registry ORDER BY id").all() as Array<{ source: string; role: string }>;
    expect(rows).toEqual([
      { source: "openclaw", role: "orchestrator" },
      { source: "frontend", role: "subagent" },
    ]);

    // invalid provenance must be rejected by CHECK
    expect(() =>
      db.prepare(
        `INSERT INTO agent_registry (id, townId, agentId, source, role)
         VALUES ('ar-3', 'town-1', 'bad', 'mystery', 'orchestrator')`,
      ).run(),
    ).toThrow();

    // unique (townId, agentId)
    expect(() =>
      db.prepare(
        `INSERT INTO agent_registry (id, townId, agentId, source, role)
         VALUES ('ar-4', 'town-1', 'orchestrator-main', 'frontend', 'orchestrator')`,
      ).run(),
    ).toThrow();
  });

  it("seeds the admin room and stays seedable for additional rooms", () => {
    const db = createGovernanceDatabase();
    migrateExpansion(db);

    // The migration itself seeds the admin company + room.
    const seededCompany = db.prepare("SELECT * FROM companies WHERE id = 'company-admin'").get() as any;
    expect(seededCompany).toMatchObject({ id: "company-admin", slug: "admin" });
    const seededRoom = db.prepare("SELECT * FROM rooms WHERE id = 'room-admin'").get() as any;
    expect(seededRoom).toMatchObject({
      name: "Sala do Administrador",
      type: "office",
      capacity: 4,
    });

    // New companies/rooms can still be created on top of the seed.
    const account = db.prepare("SELECT id FROM accounts LIMIT 1").get() as { id: string };
    db.prepare(
      `INSERT INTO companies (id, accountId, slug, name) VALUES ('co-1', ?, 'admin-co', 'Admin HQ')`,
    ).run(account.id);

    db.prepare(
      `INSERT INTO rooms (id, companyId, name, type, capacity, capabilities, orchestratorAgentId, videoCallEnabled)
       VALUES ('room-extra', 'co-1', 'Sala Extra', 'meeting', 4, '[]', 'orchestrator-main', 0)`,
    ).run();

    const room = db.prepare("SELECT * FROM rooms WHERE id = 'room-extra'").get() as any;
    expect(room).toMatchObject({
      name: "Sala Extra",
      type: "meeting",
      capacity: 4,
      orchestratorAgentId: "orchestrator-main",
      videoCallEnabled: 0,
    });
  });

  it("supports a down-up round trip for tests without losing governance data", () => {
    const db = createGovernanceDatabase();
    migrateExpansion(db);

    db.exec(`
      INSERT INTO towns (id, userId, slug, name) VALUES ('town-1', 'admin', 'admin-town', 'Admin Town');
      INSERT INTO agent_registry (id, townId, agentId, source, displayName, role)
        VALUES ('ar-1', 'town-1', 'orchestrator-main', 'openclaw', 'Main', 'orchestrator');
    `);
    expect(db.prepare("SELECT COUNT(*) AS c FROM agent_registry").get()).toEqual({ c: 1 });

    rollbackExpansionForTests(db);
    expect(tableNames(db)).not.toContain("agent_registry");
    expect(tableNames(db)).not.toContain("rooms");
    expect(tableNames(db)).toContain("plans");
    expect(tableNames(db)).toContain("accounts");
    expect((db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version).toBe(1);

    migrateExpansion(db);
    expect(tableNames(db)).toContain("agent_registry");
    expect((db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version).toBe(9);
  });

  it("rolls back all expansion tables when a step fails", () => {
    const db = createGovernanceDatabase();

    // Pre-create `companies` and `rooms` with an incompatible schema
    // (missing the `slug`/`description`/`capacity` columns the real
    // schema defines). The seed step (ADMIN_ROOM_SEED_SQL) will fail
    // with "no such column: slug" inside the transaction, forcing a
    // full rollback. No expansion tables end up created.
    db.exec(`
      CREATE TABLE companies (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL
      );
      CREATE TABLE rooms (
        id TEXT PRIMARY KEY,
        companyId TEXT NOT NULL,
        incompatible_column TEXT NOT NULL
      );
    `);

    expect(() => migrateExpansion(db)).toThrow();
    expect(tableNames(db)).not.toContain("agent_registry");
    expect(tableNames(db)).not.toContain("wallets");
    expect(tableNames(db)).not.toContain("ceo_progress");
    expect((db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version).toBe(1);
    // the conflicting pre-existing tables are untouched
    expect(tableNames(db)).toContain("rooms");
    expect(tableNames(db)).toContain("companies");
  });
});
