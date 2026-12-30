import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { rewardTask } from "@/lib/economy";

/**
 * Recompensa de uma tarefa concluída.
 * Idempotente por (userId, townId, taskId) — chamar novamente devolve
 * a mesma recompensa sem creditar de novo.
 */
export async function POST(req: Request, { params }: { params: Promise<{ taskId: string }> }) {
  const user = getSessionFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { taskId } = await params;

  let body: { townId?: string; kind?: string; agentId?: string } = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  if (!body.townId) {
    return NextResponse.json({ error: "townId is required" }, { status: 400 });
  }

  const db = getDb();
  const result = rewardTask(db, {
    userId: user.id,
    townId: body.townId,
    taskId,
    kind: body.kind,
    agentId: body.agentId,
  });

  return NextResponse.json(result);
}
