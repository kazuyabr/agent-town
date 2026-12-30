/**
 * Expansion migration (user_version 1 -> 2).
 *
 * Creates the room/company/agent/coin structures that the Agent Town
 * expansion needs on top of the v1 governance schema:
 *
 *   companies     — one or more companies per governance account
 *   rooms         — rooms belong to a company; each room can have its own
 *                   orchestrator (OpenClaw pattern: the agent represents
 *                   the room it orchestrates)
 *   agent_registry— provenance marker per agent: 'openclaw' (created in
 *                   OpenClaw, read-only here) vs 'frontend' (created in the
 *                   Agent Town UI)
 *   wallets       — Niquel balances (coin used by gameplay + marketplace)
 *   ceo_progress  — CEO leveling (xp/level per town)
 *
 * Idempotent and transactional: safe to run on every startup, and rolls back
 * fully when a step fails (same guarantees as the governance migration).
 */

import type { DatabaseSync } from "node:sqlite";

const EXPANSION_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS companies (
  id            TEXT PRIMARY KEY,
  accountId     TEXT REFERENCES accounts(id) ON DELETE CASCADE,
  slug          TEXT NOT NULL,
  name          TEXT NOT NULL,
  description   TEXT NOT NULL DEFAULT '',
  createdAt     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(accountId, slug)
);

CREATE TABLE IF NOT EXISTS rooms (
  id                    TEXT PRIMARY KEY,
  companyId             TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name                  TEXT NOT NULL,
  type                  TEXT NOT NULL DEFAULT 'workspace'
                        CHECK (type IN ('office','meeting','conference','consultation','workspace')),
  capacity              INTEGER NOT NULL DEFAULT 1,
  x                     INTEGER,
  y                     INTEGER,
  width                 INTEGER,
  height                INTEGER,
  capabilities          TEXT NOT NULL DEFAULT '[]',
  orchestratorAgentId   TEXT,
  videoCallEnabled      INTEGER NOT NULL DEFAULT 0,
  createdAt             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_rooms_company ON rooms(companyId);

CREATE TABLE IF NOT EXISTS agent_registry (
  id              TEXT PRIMARY KEY,
  townId          TEXT NOT NULL REFERENCES towns(id) ON DELETE CASCADE,
  agentId         TEXT NOT NULL,
  source          TEXT NOT NULL DEFAULT 'openclaw' CHECK (source IN ('openclaw','frontend')),
  displayName     TEXT NOT NULL DEFAULT '',
  openclawName    TEXT,
  role            TEXT NOT NULL DEFAULT 'orchestrator' CHECK (role IN ('orchestrator','subagent')),
  trainingDocs    TEXT NOT NULL DEFAULT '[]',
  model           TEXT,
  soul            TEXT,
  avatar          TEXT,
  emoji           TEXT,
  capabilities    TEXT NOT NULL DEFAULT '[]',
  createdAt       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(townId, agentId)
);

CREATE TABLE IF NOT EXISTS wallets (
  userId          TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  balanceNiqueis  INTEGER NOT NULL DEFAULT 0,
  updatedAt       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS ceo_progress (
  userId          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  townId          TEXT NOT NULL REFERENCES towns(id) ON DELETE CASCADE,
  level           INTEGER NOT NULL DEFAULT 1,
  xp              INTEGER NOT NULL DEFAULT 0,
  updatedAt       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (userId, townId)
);
`;

function tableExists(db: DatabaseSync, table: string): boolean {
  return db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(table) !== undefined;
}

/**
 * Seed da Sala do Administrador (idempotente via INSERT OR IGNORE).
 *
 * Cria a empresa-admin (accountId nulo até o admin vincular sua conta) e a
 * room administrativa `type='office'` onde os 4 orquestradores do OpenClaw
 * terão assentos fixos. Executa dentro da mesma transação da migração: se
 * falhar, o rollback descarta tudo (garantia coberta por teste).
 */
const ADMIN_ROOM_SEED_SQL = `
INSERT OR IGNORE INTO companies (id, slug, name, description)
VALUES ('company-admin', 'admin', 'Admin HQ', 'Espaço administrativo do sistema');

INSERT OR IGNORE INTO rooms (id, companyId, name, type, capacity)
VALUES ('room-admin', 'company-admin', 'Sala do Administrador', 'office', 4);
`;

function columnExists(db: DatabaseSync, table: string, column: string): boolean {
  const result = db
    .prepare("SELECT name FROM pragma_table_info(?) WHERE name = ?")
    .all(table, column);
  return result.length > 0;
}

export function migrateExpansion(db: DatabaseSync): void {
  const currentVersion = (db.prepare("PRAGMA user_version").get() as { user_version: number })
    .user_version;
  
  if (currentVersion < 2) {
    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec(EXPANSION_SCHEMA_SQL);
      db.exec(ADMIN_ROOM_SEED_SQL);
      db.exec("PRAGMA user_version = 2");
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  if (currentVersion < 3) {
    db.exec("BEGIN IMMEDIATE");
    try {
      if (!columnExists(db, "agent_registry", "model")) {
        db.exec(`ALTER TABLE agent_registry ADD COLUMN model TEXT;`);
      }
      if (!columnExists(db, "agent_registry", "soul")) {
        db.exec(`ALTER TABLE agent_registry ADD COLUMN soul TEXT;`);
      }
      if (!columnExists(db, "agent_registry", "avatar")) {
        db.exec(`ALTER TABLE agent_registry ADD COLUMN avatar TEXT;`);
      }
      db.exec("PRAGMA user_version = 3");
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  if (currentVersion < 4) {
    db.exec("BEGIN IMMEDIATE");
    try {
      // openclawName: real OpenClaw name (stable, refreshed on sync).
      // displayName becomes the editable Team Management nickname and is
      // never overwritten by the sync.
      if (!columnExists(db, "agent_registry", "openclawName")) {
        db.exec(`ALTER TABLE agent_registry ADD COLUMN openclawName TEXT;`);
        db.exec(
          `UPDATE agent_registry SET openclawName = displayName
           WHERE source = 'openclaw' AND openclawName IS NULL`,
        );
      }
      db.exec("PRAGMA user_version = 4");
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  if (currentVersion < 5) {
    db.exec("BEGIN IMMEDIATE");
    try {
      if (!columnExists(db, "agent_registry", "emoji")) {
        db.exec(`ALTER TABLE agent_registry ADD COLUMN emoji TEXT;`);
      }
      db.exec("PRAGMA user_version = 5");
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  if (currentVersion < 6) {
    db.exec("BEGIN IMMEDIATE");
    try {
      // capabilities: lista JSON das ferramentas/capacidades do agente
      // (browser, terminal, desk, meeting, ceo, funcionario, subagent, worker)
      if (!columnExists(db, "agent_registry", "capabilities")) {
        db.exec(`ALTER TABLE agent_registry ADD COLUMN capabilities TEXT NOT NULL DEFAULT '[]';`);
      }
      db.exec("PRAGMA user_version = 6");
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  if (currentVersion < 7) {
    db.exec("BEGIN IMMEDIATE");
    try {
      // Fase 3: subagente pertence a um orquestrador (sala aberta).
      if (!columnExists(db, "agent_registry", "parentOrchestratorId")) {
        db.exec(`ALTER TABLE agent_registry ADD COLUMN parentOrchestratorId TEXT;`);
      }
      // lifecycle: 'active' | 'completed' | 'failed' — o subagente some
      // da cena quando a tarefa termina.
      if (!columnExists(db, "agent_registry", "lifecycle")) {
        db.exec(`ALTER TABLE agent_registry ADD COLUMN lifecycle TEXT NOT NULL DEFAULT 'active';`);
      }
      db.exec("PRAGMA user_version = 7");
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  if (currentVersion < 8) {
    db.exec("BEGIN IMMEDIATE");
    try {
      // Fase 5: marketplace + recompensas por tarefa.
      // O catálogo é global (não pertence a uma town) e pode ser comprado
      // ou alugado com Niqueis. A posse fica registrada por usuário.
      db.exec(`
CREATE TABLE IF NOT EXISTS marketplace_items (
  id            TEXT PRIMARY KEY,
  slug          TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  description   TEXT NOT NULL DEFAULT '',
  tier          TEXT NOT NULL DEFAULT 'worker' CHECK (tier IN ('main','worker','agent')),
  skills        TEXT NOT NULL DEFAULT '[]',
  priceNiqueis  INTEGER NOT NULL DEFAULT 0 CHECK (priceNiqueis >= 0),
  rentalDays    INTEGER,
  createdAt     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS marketplace_purchases (
  id          TEXT PRIMARY KEY,
  userId      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  itemId      TEXT NOT NULL REFERENCES marketplace_items(id) ON DELETE CASCADE,
  pricePaid   INTEGER NOT NULL,
  kind        TEXT NOT NULL DEFAULT 'purchase' CHECK (kind IN ('purchase','rental')),
  expiresAt   TEXT,
  acquiredAt  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_purchases_user ON marketplace_purchases(userId);

CREATE TABLE IF NOT EXISTS task_rewards (
  id           TEXT PRIMARY KEY,
  userId       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  townId       TEXT,
  taskId       TEXT NOT NULL,
  agentId      TEXT,
  niqueis      INTEGER NOT NULL DEFAULT 0,
  xp           INTEGER NOT NULL DEFAULT 0,
  createdAt    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(userId, townId, taskId)
);
CREATE INDEX IF NOT EXISTS idx_rewards_user ON task_rewards(userId, createdAt);
`);
      db.exec("PRAGMA user_version = 8");
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  if (currentVersion < 9) {
    db.exec("BEGIN IMMEDIATE");
    try {
      // Fase 6: reuniões. Uma reunião pertence a uma sala (room) de uma town.
      // Orquestradores participam por chat (não têm webcam); humanos podem
      // entrar com webcam/áudio. A grade P2P de webcam entre humanos é
      // sinalizada pela própria reunião (sem Colyseus).
      db.exec(`
CREATE TABLE IF NOT EXISTS meetings (
  id           TEXT PRIMARY KEY,
  townId       TEXT NOT NULL,
  roomId       TEXT,
  title        TEXT NOT NULL DEFAULT 'Reunião',
  status       TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','ended')),
  createdBy    TEXT,
  createdAt    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  endedAt      TEXT
);
CREATE INDEX IF NOT EXISTS idx_meetings_town ON meetings(townId, createdAt);

CREATE TABLE IF NOT EXISTS meeting_participants (
  id          TEXT PRIMARY KEY,
  meetingId   TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
  userId      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role        TEXT NOT NULL DEFAULT 'guest' CHECK (role IN ('host','guest')),
  joinedAt    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(meetingId, userId)
);
CREATE INDEX IF NOT EXISTS idx_meeting_participants_meeting ON meeting_participants(meetingId);
`);
      db.exec("PRAGMA user_version = 9");
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
}

export function rollbackExpansionForTests(db: DatabaseSync): void {
  const currentVersion = (db.prepare("PRAGMA user_version").get() as { user_version: number })
    .user_version;
  if (currentVersion < 2) return;

  db.exec("BEGIN IMMEDIATE");
  try {
    for (const table of [
      "meeting_participants",
      "meetings",
      "task_rewards",
      "marketplace_purchases",
      "marketplace_items",
      "ceo_progress",
      "wallets",
      "agent_registry",
      "rooms",
      "companies",
    ]) {
      if (tableExists(db, table)) db.exec(`DROP TABLE ${table}`);
    }
    db.exec("PRAGMA user_version = 1");
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
