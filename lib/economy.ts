/**
 * Economia do Agent Town — Niquel (singular) / Niqueis (plural).
 *
 * Todas as operações de moeda passam por transações atômicas
 * (BEGIN IMMEDIATE / COMMIT / ROLLBACK) para evitar saldo negativo sob
 * concorrência. Nenhuma rota deve mutar saldo diretamente.
 */

import type { DatabaseSync } from "node:sqlite";

/** Recompensa padrão por tipo de tarefa concluída. */
export const REWARD_TABLE: Record<string, { niqueis: number; xp: number }> = {
  atendimento: { niqueis: 10, xp: 15 },
  dev: { niqueis: 20, xp: 25 },
  pesquisa: { niqueis: 15, xp: 20 },
  default: { niqueis: 5, xp: 10 },
};

/** Limiares de XP para subir de nível (índice = nível atual). */
export const CEO_LEVEL_THRESHOLDS = [0, 100, 250, 500, 1000, 2000, 4000];

export function levelForXp(xp: number): number {
  let level = 1;
  for (let i = 1; i < CEO_LEVEL_THRESHOLDS.length; i++) {
    if (xp >= CEO_LEVEL_THRESHOLDS[i]) level = i + 1;
  }
  return level;
}

export interface WalletRow {
  userId: string;
  balanceNiqueis: number;
  updatedAt: string;
}

export function getWallet(db: DatabaseSync, userId: string): WalletRow {
  const row = db
    .prepare("SELECT userId, balanceNiqueis, updatedAt FROM wallets WHERE userId = ?")
    .get(userId) as WalletRow | undefined;
  if (row) return row;
  db.prepare("INSERT OR IGNORE INTO wallets (userId, balanceNiqueis) VALUES (?, 0)").run(userId);
  return (
    (db
      .prepare("SELECT userId, balanceNiqueis, updatedAt FROM wallets WHERE userId = ?")
      .get(userId) as WalletRow) ?? { userId, balanceNiqueis: 0, updatedAt: "" }
  );
}

/** Operação de crédito atômica. Lança erro em caso de rollback. */
export function creditWallet(db: DatabaseSync, userId: string, amount: number): number {
  if (!Number.isInteger(amount) || amount < 0) throw new Error("Invalid credit amount");
  db.exec("BEGIN IMMEDIATE");
  try {
    getWallet(db, userId);
    db.prepare(
      "UPDATE wallets SET balanceNiqueis = balanceNiqueis + ?, updatedAt = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE userId = ?",
    ).run(amount, userId);
    const row = db
      .prepare("SELECT balanceNiqueis FROM wallets WHERE userId = ?")
      .get(userId) as { balanceNiqueis: number };
    db.exec("COMMIT");
    return row.balanceNiqueis;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

/** Debito atômico com checagem de saldo. Retorna null se saldo insuficiente. */
export function debitWallet(db: DatabaseSync, userId: string, amount: number): number | null {
  if (!Number.isInteger(amount) || amount < 0) throw new Error("Invalid debit amount");
  db.exec("BEGIN IMMEDIATE");
  try {
    getWallet(db, userId);
    const current = db
      .prepare("SELECT balanceNiqueis FROM wallets WHERE userId = ?")
      .get(userId) as { balanceNiqueis: number };
    if (current.balanceNiqueis < amount) {
      db.exec("ROLLBACK");
      return null;
    }
    db.prepare(
      "UPDATE wallets SET balanceNiqueis = balanceNiqueis - ?, updatedAt = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE userId = ?",
    ).run(amount, userId);
    const next = current.balanceNiqueis - amount;
    db.exec("COMMIT");
    return next;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export interface CeoProgressRow {
  userId: string;
  townId: string;
  level: number;
  xp: number;
  updatedAt: string;
}

export function getCeoProgress(db: DatabaseSync, userId: string, townId: string): CeoProgressRow {
  const row = db
    .prepare(
      "SELECT userId, townId, level, xp, updatedAt FROM ceo_progress WHERE userId = ? AND townId = ?",
    )
    .get(userId, townId) as CeoProgressRow | undefined;
  if (row) return row;
  db.prepare("INSERT OR IGNORE INTO ceo_progress (userId, townId) VALUES (?, ?)").run(userId, townId);
  return (
    (db
      .prepare(
        "SELECT userId, townId, level, xp, updatedAt FROM ceo_progress WHERE userId = ? AND townId = ?",
      )
      .get(userId, townId) as CeoProgressRow) ?? {
      userId,
      townId,
      level: 1,
      xp: 0,
      updatedAt: "",
    }
  );
}

/** Concede XP ao CEO de uma town e recalcula o nível (atômico). */
export function grantXp(
  db: DatabaseSync,
  userId: string,
  townId: string,
  xp: number,
): CeoProgressRow {
  if (!Number.isInteger(xp) || xp < 0) throw new Error("Invalid xp amount");
  db.exec("BEGIN IMMEDIATE");
  try {
    const current = getCeoProgress(db, userId, townId);
    const nextXp = current.xp + xp;
    const nextLevel = levelForXp(nextXp);
    db.prepare(
      "UPDATE ceo_progress SET xp = ?, level = ?, updatedAt = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE userId = ? AND townId = ?",
    ).run(nextXp, nextLevel, userId, townId);
    db.exec("COMMIT");
    return { ...current, xp: nextXp, level: nextLevel };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

/**
 * Recompensa de tarefa concluída: idempotente por (userId, townId, taskId).
 * Credita Niqueis + XP e registra em task_rewards.
 */
export function rewardTask(
  db: DatabaseSync,
  input: { userId: string; townId: string; taskId: string; kind?: string; agentId?: string },
): { reward: { niqueis: number; xp: number }; wallet: WalletRow; ceo: CeoProgressRow | null } {
  const existing = db
    .prepare(
      "SELECT niqueis, xp FROM task_rewards WHERE userId = ? AND townId = ? AND taskId = ?",
    )
    .get(input.userId, input.townId, input.taskId) as { niqueis: number; xp: number } | undefined;
  if (existing) {
    return {
      reward: { niqueis: existing.niqueis, xp: existing.xp },
      wallet: getWallet(db, input.userId),
      ceo: getCeoProgress(db, input.userId, input.townId),
    };
  }

  const kind = input.kind ?? "default";
  const reward = REWARD_TABLE[kind] ?? REWARD_TABLE.default;

  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(
      "INSERT INTO task_rewards (id, userId, townId, taskId, agentId, niqueis, xp) VALUES (?, ?, ?, ?, ?, ?, ?)",
    ).run(
      crypto.randomUUID(),
      input.userId,
      input.townId,
      input.taskId,
      input.agentId ?? null,
      reward.niqueis,
      reward.xp,
    );
    getWallet(db, input.userId);
    db.prepare(
      "UPDATE wallets SET balanceNiqueis = balanceNiqueis + ?, updatedAt = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE userId = ?",
    ).run(reward.niqueis, input.userId);
    const ceo = getCeoProgress(db, input.userId, input.townId);
    const nextXp = ceo.xp + reward.xp;
    db.prepare(
      "UPDATE ceo_progress SET xp = ?, level = ?, updatedAt = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE userId = ? AND townId = ?",
    ).run(nextXp, levelForXp(nextXp), input.userId, input.townId);
    db.exec("COMMIT");
    return {
      reward,
      wallet: getWallet(db, input.userId),
      ceo: getCeoProgress(db, input.userId, input.townId),
    };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

/** Sementes do marketplace (idempotente). */
export const MARKETPLACE_SEED: Array<{
  slug: string;
  name: string;
  description: string;
  tier: "main" | "worker" | "agent";
  skills: string[];
  priceNiqueis: number;
  rentalDays?: number;
}> = [
  {
    slug: "atendimento-whatsapp",
    name: "Atendente WhatsApp",
    description: "Responde clientes, agenda e qualifica leads no WhatsApp.",
    tier: "worker",
    skills: ["atendimento", "whatsapp", "crm"],
    priceNiqueis: 120,
    rentalDays: 30,
  },
  {
    slug: "dev-fullstack",
    name: "Dev Fullstack",
    description: "Implementa e revisa código, cria testes e documenta.",
    tier: "worker",
    skills: ["dev", "revisao", "testes"],
    priceNiqueis: 250,
  },
  {
    slug: "pesquisador-mercado",
    name: "Pesquisador de Mercado",
    description: "Coleta dados, análise competitiva e relatórios.",
    tier: "agent",
    skills: ["pesquisa", "relatorio", "dados"],
    priceNiqueis: 180,
    rentalDays: 30,
  },
  {
    slug: "coordenador-geral",
    name: "Coordenador Geral",
    description: "Orquestra subagentes e distribui tarefas.",
    tier: "main",
    skills: ["orquestracao", "gestao"],
    priceNiqueis: 500,
  },
];

export function seedMarketplace(db: DatabaseSync): void {
  db.exec("BEGIN IMMEDIATE");
  try {
    for (const item of MARKETPLACE_SEED) {
      db.prepare(
        `INSERT OR IGNORE INTO marketplace_items (id, slug, name, description, tier, skills, priceNiqueis, rentalDays)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        `item-${item.slug}`,
        item.slug,
        item.name,
        item.description,
        item.tier,
        JSON.stringify(item.skills),
        item.priceNiqueis,
        item.rentalDays ?? null,
      );
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export interface MarketplaceItemRow {
  id: string;
  slug: string;
  name: string;
  description: string;
  tier: string;
  skills: string;
  priceNiqueis: number;
  rentalDays: number | null;
  createdAt: string;
}

export function listMarketplace(db: DatabaseSync): MarketplaceItemRow[] {
  return db
    .prepare(
      "SELECT id, slug, name, description, tier, skills, priceNiqueis, rentalDays, createdAt FROM marketplace_items ORDER BY priceNiqueis ASC",
    )
    .all() as unknown as MarketplaceItemRow[];
}
