import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getCeoProgress, levelForXp, CEO_LEVEL_THRESHOLDS } from "@/lib/economy";

export async function GET(req: Request) {
  const user = getSessionFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const url = new URL(req.url);
  const townId = url.searchParams.get("townId") ?? "";
  if (!townId) return NextResponse.json({ error: "townId is required" }, { status: 400 });

  const db = getDb();
  const progress = getCeoProgress(db, user.id, townId);
  const nextThreshold = CEO_LEVEL_THRESHOLDS[progress.level] ?? null;

  return NextResponse.json({
    progress,
    nextLevelXp: nextThreshold,
    level: levelForXp(progress.xp),
  });
}
