/**
 * /api/admin/agents-registry
 *
 * GET  ?method=list             — list registered agents (openclaw + frontend)
 * POST ?method=sync-openclaw    — discover OpenClaw agents and register them
 *                                 as orchestrators (source='openclaw').
 * POST ?method=create-subagent  — create a frontend subagent (source='frontend')
 * POST ?method=attach-docs      — attach training docs to a subagent
 */

import { NextResponse } from "next/server";
import { getSessionFromRequest, isAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { discoverOpenClawAgents } from "@/lib/agents/discovery";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const method = url.searchParams.get("method") || "list";
  const townId = url.searchParams.get("townId");

  const admin = getSessionFromRequest(req);
  if (!admin || !isAdmin(admin)) {
    return NextResponse.json({ error: "Forbidden: admin required" }, { status: 403 });
  }

  if (method === "list") {
    const db = getDb();
    const rows = townId
      ? (db.prepare("SELECT * FROM agent_registry WHERE townId = ? ORDER BY source, displayName").all(townId) as any[])
      : (db.prepare("SELECT * FROM agent_registry ORDER BY source, displayName").all() as any[]);
    return NextResponse.json({ agents: rows });
  }

  return NextResponse.json({ error: "Unknown method" }, { status: 400 });
}

export async function POST(req: Request) {
  const url = new URL(req.url);
  const method = url.searchParams.get("method") || "sync-openclaw";

  const admin = getSessionFromRequest(req);
  if (!admin || !isAdmin(admin)) {
    return NextResponse.json({ error: "Forbidden: admin required" }, { status: 403 });
  }

  const db = getDb();

  if (method === "sync-openclaw") {
    let body: { townId?: string } = {};
    try {
      body = await req.json();
    } catch {
      body = {};
    }
    if (!body.townId) {
      return NextResponse.json({ error: "townId is required" }, { status: 400 });
    }

    // Verify the town exists before registering agents under it.
    const town = db.prepare("SELECT id FROM towns WHERE id = ?").get(body.townId);
    if (!town) {
      return NextResponse.json({ error: "Town not found" }, { status: 404 });
    }

    try {
      const discovered = await discoverOpenClawAgents();
      db.exec("BEGIN IMMEDIATE");
      // Refresh OpenClaw metadata + openclawName; keep the editable
      // displayName (Team Management nick) untouched.
      const upsert = db.prepare(
        `INSERT INTO agent_registry (id, townId, agentId, source, displayName, role, model, soul, avatar, emoji, capabilities, openclawName)
         VALUES (?, ?, ?, 'openclaw', ?, 'orchestrator', ?, ?, ?, ?, ?, ?)
         ON CONFLICT(townId, agentId) DO UPDATE SET
           model = excluded.model,
           soul = excluded.soul,
           avatar = excluded.avatar,
           emoji = excluded.emoji,
           capabilities = excluded.capabilities,
           openclawName = excluded.openclawName`,
      );
      // Fase 2: os orquestradores do OpenClaw ganham assento fixo na Sala do
      // Administrador como workers (crew_profiles: tier='worker' + agentId).
      const upsertCrew = db.prepare(
        `INSERT INTO crew_profiles (id, townId, seatId, roleTitle, description, personality, tier, agentId, modelPreference)
         VALUES (?, ?, ?, ?, ?, ?, 'worker', ?, ?)
         ON CONFLICT(townId, seatId) DO UPDATE SET
           roleTitle = excluded.roleTitle,
           description = excluded.description,
           personality = excluded.personality,
           agentId = excluded.agentId,
           modelPreference = excluded.modelPreference,
           updatedAt = strftime('%Y-%m-%dT%H:%M:%fZ','now')`,
      );
      let registered = 0;
      for (const agent of discovered) {
        // Capacidades: usa o que veio do config do OpenClaw; se ausente,
        // usa um conjunto padrão de ferramentas de orquestrador.
        const caps = agent.capabilities && agent.capabilities.length > 0
          ? agent.capabilities
          : ["browser", "terminal", "desk", "meeting", "ceo", "funcionario", "subagent", "worker"];
        upsert.run(
          crypto.randomUUID(),
          body.townId,
          agent.agentId,
          agent.displayName ?? agent.agentId,
          agent.model ?? null,
          agent.soul ?? null,
          agent.avatar ?? null,
          agent.emoji ?? null,
          JSON.stringify(caps),
          agent.displayName ?? agent.agentId,
        );
        upsertCrew.run(
          crypto.randomUUID(),
          body.townId,
          `admin-orch-${agent.agentId}`,
          "Orquestrador",
          agent.displayName ?? agent.agentId,
          agent.soul ?? "",
          agent.agentId,
          agent.model ?? null,
        );
        registered++;
      }
      // Drop orchestrators that disappeared from the OpenClaw discovery
      // (orphaned directories removed on disk, renamed agents, etc).
      const known = new Set(discovered.map((a) => a.agentId));
      const existing = db
        .prepare(
          `SELECT agentId FROM agent_registry
           WHERE townId = ? AND source = 'openclaw' AND role = 'orchestrator'`,
        )
        .all(body.townId) as Array<{ agentId: string }>;
      const remove = db.prepare(
        `DELETE FROM agent_registry WHERE townId = ? AND source = 'openclaw' AND agentId = ?`,
      );
      const removeCrew = db.prepare(
        `DELETE FROM crew_profiles WHERE townId = ? AND seatId = ? AND tier = 'worker'`,
      );
      let removed = 0;
      for (const row of existing) {
        if (!known.has(row.agentId)) {
          remove.run(body.townId, row.agentId);
          removeCrew.run(body.townId, `admin-orch-${row.agentId}`);
          removed++;
        }
      }
      db.exec("COMMIT");
      return NextResponse.json({ ok: true, registered, removed });
    } catch (error) {
      db.exec("ROLLBACK");
      console.error("Failed to sync OpenClaw agents:", error);
      return NextResponse.json({ error: "Failed to sync OpenClaw agents" }, { status: 500 });
    }
  }

  if (method === "create-subagent") {
    let body: {
      townId?: string;
      agentId?: string;
      displayName?: string;
      trainingDocs?: unknown;
      parentOrchestratorId?: string;
    } = {};
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
    if (!body.townId || !body.agentId || !body.displayName) {
      return NextResponse.json({ error: "townId, agentId and displayName are required" }, { status: 400 });
    }

    try {
      const id = crypto.randomUUID();
      const docs = JSON.stringify(Array.isArray(body.trainingDocs) ? body.trainingDocs : []);
      // Fase 3: o subagente nasce sob o orquestrador da sala aberta
      // (padrão OpenClaw: o agente representa a sala que controla).
      db.prepare(
        `INSERT INTO agent_registry
           (id, townId, agentId, source, displayName, role, trainingDocs, parentOrchestratorId, lifecycle)
         VALUES (?, ?, ?, 'frontend', ?, 'subagent', ?, ?, 'active')`,
      ).run(
        id,
        body.townId,
        body.agentId,
        body.displayName,
        docs,
        body.parentOrchestratorId ?? null,
      );
      return NextResponse.json({ ok: true, agentId: id });
    } catch (error) {
      const msg = error instanceof Error ? error.message : "";
      if (msg.includes("UNIQUE constraint failed")) {
        return NextResponse.json({ error: "Agent already registered in this town" }, { status: 409 });
      }
      console.error("Failed to create subagent:", error);
      return NextResponse.json({ error: "Failed to create subagent" }, { status: 500 });
    }
  }

  if (method === "finish-subagent") {
    let body: { agentId?: string; lifecycle?: string } = {};
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
    if (!body.agentId) {
      return NextResponse.json({ error: "agentId is required" }, { status: 400 });
    }
    const lifecycle = body.lifecycle === "failed" ? "failed" : "completed";
    try {
      const result = db
        .prepare(
          `UPDATE agent_registry SET lifecycle = ?
           WHERE id = ? AND role = 'subagent'`,
        )
        .run(lifecycle, body.agentId);
      if (result.changes === 0) {
        return NextResponse.json({ error: "Subagent not found" }, { status: 404 });
      }
      return NextResponse.json({ ok: true });
    } catch (error) {
      console.error("Failed to finish subagent:", error);
      return NextResponse.json({ error: "Failed to finish subagent" }, { status: 500 });
    }
  }

  if (method === "delete-subagent") {
    let body: { agentId?: string } = {};
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
    if (!body.agentId) {
      return NextResponse.json({ error: "agentId is required" }, { status: 400 });
    }
    try {
      const result = db
        .prepare("DELETE FROM agent_registry WHERE id = ? AND role = 'subagent'")
        .run(body.agentId);
      if (result.changes === 0) {
        return NextResponse.json({ error: "Subagent not found" }, { status: 404 });
      }
      return NextResponse.json({ ok: true });
    } catch (error) {
      console.error("Failed to delete subagent:", error);
      return NextResponse.json({ error: "Failed to delete subagent" }, { status: 500 });
    }
  }

  if (method === "rename") {
    let body: { agentId?: string; displayName?: string } = {};
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
    if (!body.agentId || !body.displayName || body.displayName.trim().length === 0) {
      return NextResponse.json(
        { error: "agentId and a non-empty displayName are required" },
        { status: 400 },
      );
    }
    const trimmed = body.displayName.trim().slice(0, 128);
    try {
      const result = db
        .prepare("UPDATE agent_registry SET displayName = ? WHERE id = ?")
        .run(trimmed, body.agentId);
      if (result.changes === 0) {
        return NextResponse.json({ error: "Agent not found" }, { status: 404 });
      }
      return NextResponse.json({ ok: true });
    } catch (error) {
      console.error("Failed to rename agent:", error);
      return NextResponse.json({ error: "Failed to rename agent" }, { status: 500 });
    }
  }

  if (method === "attach-docs") {
    let body: { agentId?: string; trainingDocs?: unknown } = {};
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
    if (!body.agentId || !Array.isArray(body.trainingDocs)) {
      return NextResponse.json({ error: "agentId and trainingDocs array are required" }, { status: 400 });
    }

    try {
      const result = db.prepare(
        "UPDATE agent_registry SET trainingDocs = ? WHERE id = ? AND role = 'subagent'",
      ).run(JSON.stringify(body.trainingDocs), body.agentId);
      if (result.changes === 0) {
        return NextResponse.json({ error: "Subagent not found" }, { status: 404 });
      }
      return NextResponse.json({ ok: true });
    } catch (error) {
      console.error("Failed to attach training docs:", error);
      return NextResponse.json({ error: "Failed to attach training docs" }, { status: 500 });
    }
  }

  return NextResponse.json({ error: "Unknown method" }, { status: 400 });
}
