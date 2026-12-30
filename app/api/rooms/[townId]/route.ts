import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { getDb } from "@/lib/db";

function resolveCompany(db: any, townIdOrSlug: string) {
  const town = db
    .prepare("SELECT id, slug, name, accountId FROM towns WHERE slug = ? OR id = ? LIMIT 1")
    .get(townIdOrSlug, townIdOrSlug) as any;
  if (!town) return null;

  let company = town.accountId
    ? (db
        .prepare("SELECT id, slug, name FROM companies WHERE accountId = ? ORDER BY createdAt LIMIT 1")
        .get(town.accountId) as any)
    : null;

  if (!company) {
    const id = crypto.randomUUID();
    const slug = town.slug || `company-${town.id}`;
    db.prepare(
      "INSERT INTO companies (id, accountId, slug, name, description) VALUES (?, ?, ?, ?, ?)",
    ).run(id, town.accountId ?? null, slug, town.name || slug, "Criada automaticamente pela town");
    company = { id, slug, name: town.name || slug };
  }
  return company;
}

export async function GET(req: Request, { params }: { params: Promise<{ townId: string }> }) {
  const user = getSessionFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { townId } = await params;
  const db = getDb();
  const company = resolveCompany(db, townId);

  if (!company) {
    return NextResponse.json({ error: "Company/town not found" }, { status: 404 });
  }

  const rooms = db
    .prepare("SELECT * FROM rooms WHERE companyId = ? ORDER BY createdAt DESC")
    .all(company.id) as any[];

  return NextResponse.json({ company, rooms });
}

export async function POST(req: Request, { params }: { params: Promise<{ townId: string }> }) {
  const user = getSessionFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { townId } = await params;
  const db = getDb();

  const company = resolveCompany(db, townId);

  if (!company) {
    return NextResponse.json({ error: "Company/town not found" }, { status: 404 });
  }

  let body: any = null;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!body?.name || !body.type || body.capacity === undefined) {
    return NextResponse.json({ error: "name, type and capacity are required" }, { status: 400 });
  }

  if (!Array.isArray(body.capabilities)) {
    return NextResponse.json({ error: "capabilities array is required" }, { status: 400 });
  }

  const validTypes = ["office", "meeting", "conference", "consultation", "workspace"];
  if (!validTypes.includes(body.type)) {
    return NextResponse.json({ error: "Invalid room type" }, { status: 400 });
  }

  try {
    db.exec("BEGIN IMMEDIATE");

    const existing = db
      .prepare("SELECT id FROM rooms WHERE companyId = ? AND name = ?")
      .get(company.id, body.name) as any;
    if (existing) {
      db.exec("ROLLBACK");
      return NextResponse.json({ error: "Room name already exists in this company" }, { status: 409 });
    }

    const id = crypto.randomUUID();
    const capabilitiesJson = JSON.stringify(body.capabilities ?? []);
    const videoFlag = body.videoCallEnabled ? 1 : 0;
    db.prepare(
      "INSERT INTO rooms (id, companyId, name, type, capacity, capabilities, orchestratorAgentId, videoCallEnabled) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
    ).run(
      id,
      company.id,
      body.name,
      body.type,
      body.capacity,
      capabilitiesJson,
      body.orchestratorAgentId ?? null,
      videoFlag,
    );

    db.exec("COMMIT");
    return NextResponse.json({ ok: true, room: { id, companyId: company.id, ...body } });
  } catch (error) {
    db.exec("ROLLBACK");
    console.error("Failed to create room:", error);
    return NextResponse.json({ error: "Failed to create room" }, { status: 500 });
  }
}
