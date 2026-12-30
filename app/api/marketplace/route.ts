import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { listMarketplace, seedMarketplace } from "@/lib/economy";

export async function GET(req: Request) {
  const user = getSessionFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = getDb();
  seedMarketplace(db);
  const items = listMarketplace(db);

  const purchases = db
    .prepare(
      `SELECT p.id, p.itemId, p.pricePaid, p.kind, p.expiresAt, p.acquiredAt, i.name, i.slug
       FROM marketplace_purchases p JOIN marketplace_items i ON i.id = p.itemId
       WHERE p.userId = ? ORDER BY p.acquiredAt DESC`,
    )
    .all(user.id) as unknown[];

  return NextResponse.json({
    items: items.map((item) => ({ ...item, skills: JSON.parse(item.skills || "[]") })),
    purchases,
  });
}
