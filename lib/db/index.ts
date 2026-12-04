/**
 * Server-only SQLite database access (node:sqlite, no native build).
 *
 * Singleton connection initialized with SCHEMA_SQL on first use.
 * Location: $AGENT_TOWN_DB_DIR/agent-town.db, default <repo>/.data/
 * (.data is gitignored — user data must not be committed.)
 */

import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { SCHEMA_SQL } from "./schema";

let db: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (db) return db;

  const dir =
    process.env.AGENT_TOWN_DB_DIR ?? path.join(process.cwd(), ".data");
  fs.mkdirSync(dir, { recursive: true });

  db = new DatabaseSync(path.join(dir, "agent-town.db"));
  db.exec(SCHEMA_SQL);
  return db;
}

/** Test helper: reset the cached singleton (in-memory DBs are process-local). */
export function closeDb(): void {
  db?.close();
  db = null;
}
