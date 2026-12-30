import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getWallet, seedMarketplace } from "@/lib/economy";

/**
 * Compra/locação de um item do marketplace.
 * Atômico: valida saldo e debita dentro de uma única BEGIN IMMEDIATE.
 */
export async function POST(req: Request) {
  const user = getSessionFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: { itemId?: string; kind?: "purchase" | "rental" } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!body.itemId) {
    return NextResponse.json({ error: "itemId is required" }, { status: 400 });
  }

  const db = getDb();
  seedMarketplace(db);

  const item = db
    .prepare("SELECT id, priceNiqueis, rentalDays FROM marketplace_items WHERE id = ?")
    .get(body.itemId) as
    | { id: string; priceNiqueis: number; rentalDays: number | null }
    | undefined;
  if (!item) return NextResponse.json({ error: "Item not found" }, { status: 404 });

  const kind = body.kind === "rental" && item.rentalDays ? "rental" : "purchase";

  db.exec("BEGIN IMMEDIATE");
  try {
    const wallet = getWallet(db, user.id);
    if (wallet.balanceNiqueis < item.priceNiqueis) {
      db.exec("ROLLBACK");
      return NextResponse.json({ error: "Saldo insuficiente de Niqueis" }, { status: 402 });
    }

    db.prepare(
      "UPDATE wallets SET balanceNiqueis = balanceNiqueis - ?, updatedAt = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE userId = ?",
    ).run(item.priceNiqueis, user.id);

    const expiresAt =
      kind === "rental" && item.rentalDays
        ? new Date(Date.now() + item.rentalDays * 86_400_000).toISOString()
        : null;

    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO marketplace_purchases (id, userId, itemId, pricePaid, kind, expiresAt)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(id, user.id, item.id, item.priceNiqueis, kind, expiresAt);

    const updatedWallet = db
      .prepare("SELECT balanceNiqueis FROM wallets WHERE userId = ?")
      .get(user.id) as { balanceNiqueis: number };

    db.exec("COMMIT");
    return NextResponse.json({
      ok: true,
      purchase: { id, itemId: item.id, pricePaid: item.priceNiqueis, kind, expiresAt },
      balanceNiqueis: updatedWallet.balanceNiqueis,
    });
  } catch (error) {
    db.exec("ROLLBACK");
    console.error("Marketplace purchase failed:", error);
    return NextResponse.json({ error: "Falha ao comprar item" }, { status: 500 });
  }
}
