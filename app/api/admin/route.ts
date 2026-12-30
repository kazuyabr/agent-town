import { NextResponse } from "next/server";
import { getSessionFromRequest, isAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const method = url.searchParams.get("method") || "me";

  if (method === "me") {
    const user = getSessionFromRequest(req);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ user, isAdmin: isAdmin(user) });
  }

  // New: Admin listing endpoint
  if (method === "admins") {
    const admin = getSessionFromRequest(req);
    if (!admin || !isAdmin(admin)) {
      return NextResponse.json({ error: "Forbidden: admin required" }, { status: 403 });
    }
    const db = getDb();
    const admins = db.prepare("SELECT id, email, name FROM users WHERE role = 'admin' ORDER BY email").all() as any[];
    return NextResponse.json({ admins });
  }

  // New: Account listing endpoint
  if (method === "accounts") {
    const admin = getSessionFromRequest(req);
    if (!admin || !isAdmin(admin)) {
      return NextResponse.json({ error: "Forbidden: admin required" }, { status: 403 });
    }
    const db = getDb();
    const accounts = db.prepare(
      `SELECT a.id, a.name, p.name AS planName
       FROM accounts a
       LEFT JOIN plans p ON a.planId = p.id
       ORDER BY a.name`
    ).all() as any[];
    return NextResponse.json({ accounts });
  }

  // New: Audit history endpoint
  if (method === "audit") {
    const admin = getSessionFromRequest(req);
    if (!admin || !isAdmin(admin)) {
      return NextResponse.json({ error: "Forbidden: admin required" }, { status: 403 });
    }
    const db = getDb();
    const limit = Math.min(parseInt(url.searchParams.get("limit") || "100", 10), 1000);
    const auditLogs = db.prepare(
      `SELECT al.id, al.actorId, al.targetAccountId, al.action, al.reason, al.beforeValue, al.afterValue, al.createdAt,
               u.email AS actorEmail
       FROM audit_logs al
       LEFT JOIN users u ON al.actorId = u.id
       ORDER BY al.createdAt DESC
       LIMIT ?`
    ).all(limit) as any[];
    return NextResponse.json({ auditLogs });
  }

  return NextResponse.json({ error: "Unknown method" }, { status: 400 });
}

export async function POST(req: Request) {
  const url = new URL(req.url);
  const method = url.searchParams.get("method") || "grant-admin";

  const admin = getSessionFromRequest(req);
  if (!admin || !isAdmin(admin)) {
    return NextResponse.json({ error: "Forbidden: admin required" }, { status: 403 });
  }

  const db = getDb();

  if (method === "grant-admin") {
    let body: any = null;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
    if (!body || !body.userId) {
      return NextResponse.json({ error: "userId is required" }, { status: 400 });
    }

    try {
      db.exec("BEGIN IMMEDIATE");
      const adminCount = db.prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'").get() as any;
      if (adminCount.cnt <= 1) {
        db.exec("ROLLBACK");
        return NextResponse.json({ error: "Cannot demote the last global admin" }, { status: 400 });
      }
      db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(body.userId);
      db.exec("COMMIT");
      return NextResponse.json({ ok: true });
    } catch (error) {
      db.exec("ROLLBACK");
      console.error("Failed to grant admin:", error);
      return NextResponse.json({ error: "Failed to grant admin" }, { status: 500 });
    }
  }

  if (method === "revoke-admin") {
    let body: any = null;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
    if (!body || !body.userId) {
      return NextResponse.json({ error: "userId is required" }, { status: 400 });
    }

    try {
      db.exec("BEGIN IMMEDIATE");
      const adminCount = db.prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'").get() as any;
      if (adminCount.cnt <= 1) {
        db.exec("ROLLBACK");
        return NextResponse.json({ error: "Cannot demote the last global admin" }, { status: 400 });
      }
      db.prepare("UPDATE users SET role = 'user' WHERE id = ?").run(body.userId);
      db.exec("COMMIT");
      return NextResponse.json({ ok: true });
    } catch (error) {
      db.exec("ROLLBACK");
      console.error("Failed to revoke admin:", error);
      return NextResponse.json({ error: "Failed to revoke admin" }, { status: 500 });
    }
  }

  if (method === "plans") {
      const planId = url.searchParams.get("planId") || "";
    const subMethod = url.searchParams.get("sub") || "list";

    if (subMethod === "list") {
      const rows = db.prepare("SELECT id, name, deactivatedAt, createdAt FROM plans ORDER BY createdAt").all() as any[];
      return NextResponse.json({ plans: rows });
    }

    if (subMethod === "create") {
      let body: any = null;
      try {
        body = await req.json();
      } catch {
        return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
      }
      if (!body?.name) {
        return NextResponse.json({ error: "Plan name is required" }, { status: 400 });
      }

      const id = crypto.randomUUID();
      const normalizedName = body.name;
      try {
        db.prepare("INSERT INTO plans (id, name) VALUES (?, ?)").run(id, normalizedName);
        const capabilities = ["towns", "public_towns", "external_gateways", "crew_profiles", "avatars", "chat"];
        for (const cap of capabilities) {
          db.prepare("INSERT OR IGNORE INTO plan_entitlements (planId, capability, limitValue) VALUES (?, ?, NULL)").run(id, cap);
        }
        return NextResponse.json({ plan: { id, name: normalizedName } });
      } catch (error) {
        const msg = error instanceof Error ? error.message : "";
        if (msg.includes("UNIQUE constraint failed")) {
          return NextResponse.json({ error: "Plan name already exists" }, { status: 409 });
        }
        console.error("Failed to create plan:", error);
        return NextResponse.json({ error: "Failed to create plan" }, { status: 500 });
      }
    }

    if (subMethod === "update") {
      const planId = url.searchParams.get("planId") || "";
      if (!planId) {
        return NextResponse.json({ error: "planId is required" }, { status: 400 });
      }

      let body: any = null;
      try {
        body = await req.json();
      } catch {
        return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
      }

      try {
        const updates: string[] = [];
        const values: any[] = [];

        if (body?.name) {
          updates.push("name = ?");
          values.push(body.name);
        }
        if (body?.deactivatedAt !== undefined) {
          if (body.deactivatedAt) {
            updates.push("deactivatedAt = strftime('%Y-%m-%dT%H:%M:%fZ','now')");
          } else {
            updates.push("deactivatedAt = NULL");
          }
        }

        if (updates.length === 0) {
          return NextResponse.json({ error: "No fields to update" }, { status: 400 });
        }

        updates.push("updatedAt = strftime('%Y-%m-%dT%H:%M:%fZ','now')");
        values.push(planId);

        const setClause = updates.join(", ");
        db.prepare(`UPDATE plans SET ${setClause} WHERE id = ?`).run(...values);
        return NextResponse.json({ ok: true });
      } catch (error) {
        console.error("Failed to update plan:", error);
        return NextResponse.json({ error: "Failed to update plan" }, { status: 500 });
      }
    }

    if (subMethod === "delete") {
      const planId = url.searchParams.get("planId") || "";
      if (!planId) {
        return NextResponse.json({ error: "planId is required" }, { status: 400 });
      }

      try {
        const accountCount = db.prepare("SELECT COUNT(*) AS cnt FROM accounts WHERE planId = ? AND planId IS NOT NULL").get(planId) as any;
        if (accountCount.cnt > 0) {
          return NextResponse.json({ error: "Cannot deactivate plan with assigned accounts" }, { status: 400 });
        }

        db.prepare("UPDATE plans SET deactivatedAt = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(planId);
        return NextResponse.json({ ok: true });
      } catch (error) {
        console.error("Failed to deactivate plan:", error);
        return NextResponse.json({ error: "Failed to deactivate plan" }, { status: 500 });
      }
    }

    if (subMethod === "getEntitlements") {
      const planId = url.searchParams.get("planId") || "";
      if (!planId) {
        return NextResponse.json({ error: "planId is required" }, { status: 400 });
      }

          const rows = db.prepare("SELECT capability, limitValue FROM plan_entitlements WHERE planId = ?").all(planId) as Array<{ capability: string; limitValue: number | null }>;
      return NextResponse.json({ entitlements: rows });
    }

    if (subMethod === "updateEntitlements") {
      let body: any = null;
      try {
        body = await req.json();
      } catch {
        return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
      }
      if (!body?.capabilities || !Array.isArray(body.capabilities)) {
        return NextResponse.json({ error: "capabilities array is required" }, { status: 400 });
      }

      try {
        db.exec("BEGIN IMMEDIATE");
        for (const cap of body.capabilities) {
          if (!cap?.capability) {
            db.exec("ROLLBACK");
            return NextResponse.json({ error: "Each capability must have a name" }, { status: 400 });
          }
          const limitValue = cap.limitValue !== undefined ? cap.limitValue : null;
          db.prepare("INSERT OR REPLACE INTO plan_entitlements (planId, capability, limitValue) VALUES (?, ?, ?)").run(planId, cap.capability, limitValue);
        }
        db.exec("COMMIT");
        return NextResponse.json({ ok: true });
      } catch (error) {
        db.exec("ROLLBACK");
        console.error("Failed to update plan entitlements:", error);
        return NextResponse.json({ error: "Failed to update plan entitlements" }, { status: 500 });
      }
    }

    return NextResponse.json({ error: "Unknown plan sub-method" }, { status: 400 });
  }

  if (method === "exceptions") {
    const subMethod = url.searchParams.get("sub") || "list";

    if (subMethod === "list") {
      const rows = db.prepare(
        `SELECT ae.id, ae.accountId, ae.capability, ae.expiresAt, ae.reason, u.email, a.name AS accountName, p.name AS planName
         FROM account_exceptions ae
         JOIN accounts a ON ae.accountId = a.id
                  JOIN users u ON a.userId = u.id
         LEFT JOIN plans p ON a.planId = p.id
         WHERE ae.expiresAt > strftime('%Y-%m-%dT%H:%M:%fZ','now')
         ORDER BY ae.createdAt DESC`,
      ).all() as any[];
      return NextResponse.json({ exceptions: rows });
    }

    if (subMethod === "create") {
      let body: any = null;
      try {
        body = await req.json();
      } catch {
        return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
      }
      if (!body?.accountId || !body?.capability || !body?.expiresAt || !body?.reason) {
        return NextResponse.json({ error: "accountId, capability, expiresAt and reason are required" }, { status: 400 });
      }
      if (body.reason.trim().length === 0) {
        return NextResponse.json({ error: "Reason must not be empty" }, { status: 400 });
      }

      const id = crypto.randomUUID();
      try {
        db.prepare("INSERT INTO account_exceptions (id, accountId, capability, expiresAt, reason, createdAt) VALUES (?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ','now'))").run(id, body.accountId, body.capability, body.expiresAt, body.reason);
        return NextResponse.json({ exception: { id, ...body } });
      } catch (error) {
        console.error("Failed to create exception:", error);
        return NextResponse.json({ error: "Failed to create exception" }, { status: 500 });
      }
    }

    if (subMethod === "delete") {
      const exceptionId = url.searchParams.get("exceptionId") || "";
      if (!exceptionId) {
        return NextResponse.json({ error: "exceptionId is required" }, { status: 400 });
      }

      try {
        db.prepare("DELETE FROM account_exceptions WHERE id = ?").run(exceptionId);
        return NextResponse.json({ ok: true });
      } catch (error) {
        console.error("Failed to revoke exception:", error);
        return NextResponse.json({ error: "Failed to revoke exception" }, { status: 500 });
      }
    }

    return NextResponse.json({ error: "Unknown exception sub-method" }, { status: 400 });
  }

  if (method === "rollout") {
    const subMethod = url.searchParams.get("sub") || "list";

    if (subMethod === "list") {
      const rows = db.prepare("SELECT featureKey, stage, updatedAt FROM feature_rollouts ORDER BY featureKey").all() as any[];
      return NextResponse.json({ rollout: rows });
    }

    if (subMethod === "update") {
      let body: any = null;
      try {
        body = await req.json();
      } catch {
        return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
      }
      if (!body?.stage || !["internal", "beta", "public"].includes(body.stage)) {
        return NextResponse.json({ error: "stage must be one of: internal, beta, public" }, { status: 400 });
      }

      const featureKey = url.searchParams.get("featureKey") || "";
      if (!featureKey) {
        return NextResponse.json({ error: "featureKey is required" }, { status: 400 });
      }

      try {
        db.prepare("UPDATE feature_rollouts SET stage = ?, updatedAt = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE featureKey = ?").run(body.stage, featureKey);
        return NextResponse.json({ ok: true });
      } catch (error) {
        console.error("Failed to update rollout stage:", error);
        return NextResponse.json({ error: "Failed to update rollout stage" }, { status: 500 });
      }
    }

    if (subMethod === "getAccounts") {
      const featureKey = url.searchParams.get("featureKey") || "";
      if (!featureKey) {
        return NextResponse.json({ error: "featureKey is required" }, { status: 400 });
      }

      const rows = db.prepare(
        `SELECT a.id, a.name, u.email, ae.expiresAt AS exceptionExpiresAt
         FROM accounts a
         JOIN memberships m ON a.id = m.accountId
                  JOIN users u ON m.userId = u.id
         LEFT JOIN account_exceptions ae ON ae.accountId = a.id AND ae.capability = ?
         WHERE ae.id IS NULL OR ae.expiresAt > strftime('%Y-%m-%dT%H:%M:%fZ','now')
         ORDER BY u.email`,
          ).all(featureKey) as any[];
      return NextResponse.json({ accounts: rows });
    }

    return NextResponse.json({ error: "Unknown rollout sub-method" }, { status: 400 });
  }

  return NextResponse.json({ error: "Unknown method" }, { status: 400 });
}

export async function DELETE(req: Request) {
  const url = new URL(req.url);
  const method = url.searchParams.get("method") || "revoke-admin";

  const admin = getSessionFromRequest(req);
  if (!admin || !isAdmin(admin)) {
    return NextResponse.json({ error: "Forbidden: admin required" }, { status: 403 });
  }

  const db = getDb();

  if (method === "revoke-admin") {
    let body: any = null;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
    if (!body || !body.userId) {
      return NextResponse.json({ error: "userId is required" }, { status: 400 });
    }

    try {
      db.exec("BEGIN IMMEDIATE");
      const adminCount = db.prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'").get() as any;
      if (adminCount.cnt <= 1) {
        db.exec("ROLLBACK");
        return NextResponse.json({ error: "Cannot demote the last global admin" }, { status: 400 });
      }
      db.prepare("UPDATE users SET role = 'user' WHERE id = ?").run(body.userId);
      db.exec("COMMIT");
      return NextResponse.json({ ok: true });
    } catch (error) {
      db.exec("ROLLBACK");
      console.error("Failed to revoke admin:", error);
      return NextResponse.json({ error: "Failed to revoke admin" }, { status: 500 });
    }
  }

  return NextResponse.json({ error: "Unknown method" }, { status: 400 });
}