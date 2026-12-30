/**
 * Seeds the demo accounts for the Agent Town dev environment:
 *   - admin@agenttown.dev (admin role)
 *   - ceo@agenttown.dev   (user role + one public town)
 *
 * Idempotent: users are only created when they don't exist yet.
 * Run from the repo root: npx tsx scripts/seed-users.ts
 */

import crypto from "node:crypto";
import { getDb, closeDb } from "../lib/db";
import { createUser } from "../lib/auth";

const ADMIN = {
  email: "admin@agenttown.dev",
  password: "admin123",
  name: "Town Admin",
  role: "admin" as const,
};
const CEO = {
  email: "ceo@agenttown.dev",
  password: "ceo12345",
  name: "Test CEO",
  role: "user" as const,
};

function main() {
  const db = getDb();

  for (const account of [ADMIN, CEO]) {
    const result = createUser(account.email, account.password, account.name, account.role);
    if ("error" in result) {
      if (result.error === "Email already registered") {
        console.log(`- ${account.email} already exists (skipped)`);
        continue;
      }
      console.error(`Failed to create ${account.email}: ${result.error}`);
      process.exitCode = 1;
    } else {
      console.log(`- created ${account.email} (${account.role})`);
    }
  }

  // Give the CEO a public town to enter the world with.
  const ceo = db.prepare("SELECT id FROM users WHERE email = ?").get(CEO.email) as
    | { id: string }
    | undefined;
  if (ceo) {
    const membership = db
      .prepare(
        "SELECT accountId FROM memberships WHERE userId = ? ORDER BY role = 'owner' DESC LIMIT 1",
      )
      .get(ceo.id) as { accountId: string } | undefined;
    const existingTown = db
      .prepare("SELECT id FROM towns WHERE userId = ? AND slug = ?")
      .get(ceo.id, "demo-office") as { id: string } | undefined;
    if (!existingTown && membership) {
      db.prepare(
        `INSERT INTO towns (id, userId, accountId, slug, name, segment, isPublic, maxCapacity, createdAt)
         VALUES (?, ?, ?, 'demo-office', 'Demo Office', 'general', 1, 8, strftime('%Y-%m-%dT%H:%M:%fZ','now'))`,
      ).run(crypto.randomUUID(), ceo.id, membership.accountId);
      console.log(`- created demo town for ${CEO.email}`);
    } else if (existingTown) {
      console.log(`- demo town for ${CEO.email} already exists (skipped)`);
    } else {
      console.error(`- could not create demo town: ${CEO.email} has no account membership`);
      process.exitCode = 1;
    }
  }

  closeDb();
  console.log("\nSeeded demo accounts:");
  console.log(`  Admin : ${ADMIN.email} / ${ADMIN.password}`);
  console.log(`  CEO   : ${CEO.email} / ${CEO.password}`);
}

main();
