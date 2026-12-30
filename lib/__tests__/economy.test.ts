import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import { SCHEMA_SQL } from "../db/schema";
import { migrateGovernance } from "../db/governance-migration";
import { migrateExpansion } from "../db/expansion-migration";
import {
  creditWallet,
  debitWallet,
  getCeoProgress,
  getWallet,
  grantXp,
  levelForXp,
  listMarketplace,
  rewardTask,
  seedMarketplace,
} from "../economy";

const databases: DatabaseSync[] = [];

function createDb(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  databases.push(db);
  db.exec(SCHEMA_SQL);
  db.exec(`
    INSERT INTO users (id, email, name, passwordHash, role)
    VALUES ('u1', 'u1@example.test', 'User One', 'hash', 'user'),
           ('u2', 'u2@example.test', 'User Two', 'hash', 'user');
  `);
  migrateGovernance(db);
  migrateExpansion(db);
  db.exec(`
    INSERT INTO towns (id, userId, slug, name)
    VALUES ('town-1', 'u1', 'town-one', 'Town One'),
           ('town-2', 'u1', 'town-two', 'Town Two');
  `);
  return db;
}

afterEach(() => {
  for (const db of databases.splice(0)) db.close();
});

describe("economy — wallet", () => {
  it("creates a zeroed wallet on first access", () => {
    const db = createDb();
    const wallet = getWallet(db, "u1");
    expect(wallet.balanceNiqueis).toBe(0);
  });

  it("credits and debits atomically", () => {
    const db = createDb();
    expect(creditWallet(db, "u1", 100)).toBe(100);
    expect(creditWallet(db, "u1", 50)).toBe(150);
    expect(debitWallet(db, "u1", 30)).toBe(120);
    expect(getWallet(db, "u1").balanceNiqueis).toBe(120);
  });

  it("refuses debit when balance is insufficient and keeps the balance intact", () => {
    const db = createDb();
    creditWallet(db, "u1", 40);
    expect(debitWallet(db, "u1", 100)).toBeNull();
    expect(getWallet(db, "u1").balanceNiqueis).toBe(40);
  });

  it("isolates wallets per user", () => {
    const db = createDb();
    creditWallet(db, "u1", 10);
    creditWallet(db, "u2", 25);
    expect(getWallet(db, "u1").balanceNiqueis).toBe(10);
    expect(getWallet(db, "u2").balanceNiqueis).toBe(25);
  });
});

describe("economy — CEO leveling", () => {
  it("maps xp to level using the threshold table", () => {
    expect(levelForXp(0)).toBe(1);
    expect(levelForXp(99)).toBe(1);
    expect(levelForXp(100)).toBe(2);
    expect(levelForXp(250)).toBe(3);
    expect(levelForXp(500)).toBe(4);
  });

  it("grants xp and recalculates level", () => {
    const db = createDb();
    const first = grantXp(db, "u1", "town-1", 60);
    expect(first.xp).toBe(60);
    expect(first.level).toBe(1);

    const second = grantXp(db, "u1", "town-1", 60);
    expect(second.xp).toBe(120);
    expect(second.level).toBe(2);
  });

  it("keeps progress isolated per town", () => {
    const db = createDb();
    grantXp(db, "u1", "town-1", 100);
    expect(getCeoProgress(db, "u1", "town-1").level).toBe(2);
    expect(getCeoProgress(db, "u1", "town-2").level).toBe(1);
  });
});

describe("economy — task rewards", () => {
  it("credits niqueis and xp and is idempotent per task", () => {
    const db = createDb();
    const first = rewardTask(db, {
      userId: "u1",
      townId: "town-1",
      taskId: "task-1",
      kind: "dev",
    });
    expect(first.reward).toEqual({ niqueis: 20, xp: 25 });
    expect(first.wallet.balanceNiqueis).toBe(20);
    expect(first.ceo?.xp).toBe(25);

    // Replaying the same task must not double-credit.
    const replay = rewardTask(db, {
      userId: "u1",
      townId: "town-1",
      taskId: "task-1",
      kind: "dev",
    });
    expect(replay.reward).toEqual({ niqueis: 20, xp: 25 });
    expect(getWallet(db, "u1").balanceNiqueis).toBe(20);
    expect(getCeoProgress(db, "u1", "town-1").xp).toBe(25);
  });

  it("falls back to default reward for unknown task kinds", () => {
    const db = createDb();
    const result = rewardTask(db, {
      userId: "u1",
      townId: "town-1",
      taskId: "task-unknown",
      kind: "nao-existe",
    });
    expect(result.reward).toEqual({ niqueis: 5, xp: 10 });
  });
});

describe("economy — marketplace", () => {
  it("seeds the catalog idempotently", () => {
    const db = createDb();
    seedMarketplace(db);
    const firstCount = listMarketplace(db).length;
    seedMarketplace(db);
    expect(listMarketplace(db).length).toBe(firstCount);
    expect(firstCount).toBeGreaterThan(0);
  });

  it("lists items ordered by price", () => {
    const db = createDb();
    seedMarketplace(db);
    const prices = listMarketplace(db).map((item) => item.priceNiqueis);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
  });
});
