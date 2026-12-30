import { NextResponse } from "next/server";
import { getSessionFromRequest, isAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";

interface Company {
  id: string;
  accountId: string;
  name: string;
  slug: string;
  description: string;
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
    const rows = db.prepare("SELECT id, accountId, name, slug, description FROM companies ORDER BY createdAt").all() as any[];
    return NextResponse.json({ companies: rows });
  }

  if (method === "create") {
    let body: any = null;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
    if (!body?.name || !body?.slug || !body?.accountId) {
      return NextResponse.json({ error: "accountId, name and slug are required" }, { status: 400 });
    }

    const db = getDb();
    const id = crypto.randomUUID();
    try {
      db.prepare("INSERT INTO companies (id, accountId, name, slug, description) VALUES (?, ?, ?, ?, ?)").run(id, body.accountId, body.name, body.slug, body.description || "");
      return NextResponse.json({ company: { id, ...body } });
    } catch (error) {
      const msg = error instanceof Error ? error.message : "";
      if (msg.includes("UNIQUE constraint failed")) {
        return NextResponse.json({ error: "Slug already exists for this account" }, { status: 409 });
      }
      console.error("Failed to create company:", error);
      return NextResponse.json({ error: "Failed to create company" }, { status: 500 });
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
      db.prepare("DELETE FROM companies WHERE id = ?").run(body.id);
      return NextResponse.json({ ok: true });
    } catch (error) {
      console.error("Failed to delete company:", error);
      return NextResponse.json({ error: "Failed to delete company" }, { status: 500 });
    }
  }

  return NextResponse.json({ error: "Unknown method" }, { status: 400 });
}