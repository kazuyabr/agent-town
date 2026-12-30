/**
 * SQLite schema for Agent Town multi-tenant data (Q8/Q12/Q13).
 *
 * Uses node:sqlite (built into Node 22.5+/26) — no native compilation.
 *
 * Design decisions from the design tree:
 * - Q9:  one OpenClaw agent per user on shared gateway (tenants/<userId>)
 * - Q12: business data on server; UI prefs stay in localStorage
 * - Q13: global admin flag; users own their world
 * - Q15/Q21: crew profiles mirror OpenClaw agent identity (SOUL/IDENTITY)
 * - Q25: Town slug = <company>-<segment>
 */

export const SCHEMA_SQL = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL DEFAULT '',
  passwordHash  TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user','admin')),
  createdAt     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  id            TEXT PRIMARY KEY,
  userId        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expiresAt     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(userId);

CREATE TABLE IF NOT EXISTS towns (
  id            TEXT PRIMARY KEY,
  userId        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slug          TEXT NOT NULL,
  name          TEXT NOT NULL,
  segment       TEXT NOT NULL DEFAULT 'general',
  isExternal    INTEGER NOT NULL DEFAULT 0,
  externalUrl   TEXT,
  externalToken TEXT,
  isPublic      INTEGER NOT NULL DEFAULT 0,
  maxCapacity   INTEGER NOT NULL DEFAULT 0,
  createdAt     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(userId, slug)
);

CREATE TABLE IF NOT EXISTS crew_profiles (
  id             TEXT PRIMARY KEY,
  townId         TEXT NOT NULL REFERENCES towns(id) ON DELETE CASCADE,
  seatId         TEXT NOT NULL,
  roleTitle      TEXT NOT NULL DEFAULT '',
  description    TEXT NOT NULL DEFAULT '',
  skills         TEXT NOT NULL DEFAULT '[]',
  reportingTo    TEXT,
  personality    TEXT NOT NULL DEFAULT '',
  modelPreference TEXT,
  tier           TEXT NOT NULL DEFAULT 'worker' CHECK (tier IN ('main','worker','agent')),
  agentId        TEXT,
  updatedAt      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(townId, seatId)
);


CREATE TABLE IF NOT EXISTS task_history (
  id            TEXT PRIMARY KEY,
  townId        TEXT NOT NULL REFERENCES towns(id) ON DELETE CASCADE,
  taskId        TEXT NOT NULL,
  seatId        TEXT,
  agentId       TEXT,
  message       TEXT NOT NULL,
  status        TEXT NOT NULL,
  result        TEXT,
  createdAt     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  completedAt   TEXT
);
CREATE INDEX IF NOT EXISTS idx_task_history_town ON task_history(townId, createdAt);

CREATE TABLE IF NOT EXISTS avatars (
  id            TEXT PRIMARY KEY,
  userId        TEXT NOT NULL REFERENCES users(id),
  townId        TEXT REFERENCES towns(id), -- NULL = lobby global
  x             INTEGER NOT NULL DEFAULT 0,
  y             INTEGER NOT NULL DEFAULT 0,
  skinId        TEXT,
  emote         TEXT,
  updatedAt     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(userId, townId)
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id            TEXT PRIMARY KEY,
  senderId      TEXT NOT NULL REFERENCES users(id),
  townId        TEXT,
  content       TEXT NOT NULL,
  createdAt     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_chat_town ON chat_messages(townId, createdAt);

`;
