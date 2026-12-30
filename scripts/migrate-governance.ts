import { closeDb, getDb } from "../lib/db";

try {
  const db = getDb();
  const { user_version: version } = db.prepare("PRAGMA user_version").get() as {
    user_version: number;
  };
  console.log(`Database migrations complete (schema version ${version}).`);
} catch (error) {
  console.error("Database migration failed:", error);
  process.exitCode = 1;
} finally {
  closeDb();
}
