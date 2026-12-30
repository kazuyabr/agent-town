import { NextResponse } from "next/server";
import { getSessionFromRequest, isAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";

interface SalesRecord {
  id: string;
  ceoId: string;
  amount: number;
  status: "pending" | "completed" | "cancelled";
  createdAt: string;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const method = url.searchParams.get("method") || "list";

  const admin = getSessionFromRequest(req);
  if (!admin || !isAdmin(admin)) {
    return NextResponse.json({ error: "Forbidden: admin required" }, { status: 403 });
  }

  if (method === "list") {
    const db = getDb();
    const rows = db.prepare("SELECT id, ceoId, amount, status, createdAt FROM sales ORDER BY createdAt DESC").all() as any[];
    return NextResponse.json({ sales: rows });
  }

  if (method === "create") {
    let body: any = null;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
    if (!body?.ceoId || !body?.amount) {
      return NextResponse.json({ error: "ceoId and amount are required" }, { status: 400 });
    }

    const db = getDb();
    const id = crypto.randomUUID();
    try {
      db.prepare("INSERT INTO sales (id, ceoId, amount, status, createdAt) VALUES (?, ?, ?, ?, ?)").run(id, body.ceoId, body.amount, "pending", new Date().toISOString());
      return NextResponse.json({ sale: { id, ...body, status: "pending" } });
    } catch (error) {
      console.error("Failed to create sale:", error);
      return NextResponse.json({ error: "Failed to create sale" }, { status: 500 });
    }
  }

  if (method === "update") {
    let body: any = null;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
    if (!body?.id || !body?.status) {
      return NextResponse.json({ error: "id and status are required" }, { status: 400 });
    }

    const db = getDb();
    try {
      db.prepare("UPDATE sales SET status = ? WHERE id = ?").run(body.status, body.id);
      return NextResponse.json({ ok: true });
    } catch (error) {
      console.error("Failed to update sale:", error);
      return NextResponse.json({ error: "Failed to update sale" }, { status: 500 });
    }
  }

  if (method === "delete") {
    let body: any = null;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
    if (!body?.id) {
      return NextResponse.json({ error: "id is required" }, { status: 400 });
    }

    const db = getDb();
    try {
      db.prepare("DELETE FROM sales WHERE id = ?").run(body.id);
      return NextResponse.json({ ok: true });
    } catch (error) {
      console.error("Failed to delete sale:", error);
      return NextResponse.json({ error: "Failed to delete sale" }, { status: 500 });
    }
  }

  return NextResponse.json({ error: "Unknown method" }, { status: 400 });
}