import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionFromRequest } from "@/lib/auth";
import { parseCrewProfileFields, serializeCrewProfile } from "@/lib/crew-profiles";

type RouteContext = { params: Promise<{ townId: string }> };

function findOwnedTown(townId: string, userId: string) {
  return getDb()
    .prepare("SELECT id FROM towns WHERE id = ? AND userId = ? AND isExternal = 0")
    .get(townId, userId);
}

export async function GET(req: Request, { params }: RouteContext) {
  const user = getSessionFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { townId } = await params;
  const db = getDb();
  if (!findOwnedTown(townId, user.id)) {
    return NextResponse.json({ error: "Town not found" }, { status: 404 });
  }

  const rows = db
    .prepare(
      `SELECT id, seatId, roleTitle, description, skills, reportingTo, personality,
              modelPreference, tier, agentId, updatedAt
       FROM crew_profiles WHERE townId = ? ORDER BY seatId`,
    )
    .all(townId);
  try {
    return NextResponse.json({
      profiles: rows.map((row) =>
        serializeCrewProfile(row as Parameters<typeof serializeCrewProfile>[0]),
      ),
    });
  } catch (error) {
    console.error("Failed to read crew profiles:", error);
    return NextResponse.json({ error: "Stored crew profile data is invalid" }, { status: 500 });
  }
}

export async function POST(req: Request, { params }: RouteContext) {
  const user = getSessionFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { townId } = await params;
  const db = getDb();
  if (!findOwnedTown(townId, user.id)) {
    return NextResponse.json({ error: "Town not found" }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = parseCrewProfileFields(body, false);
  if (!parsed.fields) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const fields = {
    seatId: parsed.fields.seatId!,
    roleTitle: parsed.fields.roleTitle ?? "",
    description: parsed.fields.description ?? "",
    skills: JSON.stringify(parsed.fields.skills ?? []),
    reportingTo: parsed.fields.reportingTo ?? null,
    personality: parsed.fields.personality ?? "",
    modelPreference: parsed.fields.modelPreference ?? null,
    tier: parsed.fields.tier ?? "worker",
    agentId: parsed.fields.agentId ?? null,
  };
  const id = crypto.randomUUID();

  try {
    db.prepare(
      `INSERT INTO crew_profiles
         (id, townId, seatId, roleTitle, description, skills, reportingTo, personality,
          modelPreference, tier, agentId)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      townId,
      fields.seatId,
      fields.roleTitle,
      fields.description,
      fields.skills,
      fields.reportingTo,
      fields.personality,
      fields.modelPreference,
      fields.tier,
      fields.agentId,
    );
  } catch (error) {
    if (error instanceof Error && error.message.includes("UNIQUE constraint failed")) {
      return NextResponse.json({ error: "A crew profile already exists for this seat" }, { status: 409 });
    }
    console.error("Failed to create crew profile:", error);
    return NextResponse.json({ error: "Failed to create crew profile" }, { status: 500 });
  }

  const row = db
    .prepare(
      `SELECT id, seatId, roleTitle, description, skills, reportingTo, personality,
              modelPreference, tier, agentId, updatedAt
       FROM crew_profiles WHERE id = ?`,
    )
    .get(id);
  return NextResponse.json(
    { profile: serializeCrewProfile(row as Parameters<typeof serializeCrewProfile>[0]) },
    { status: 201 },
  );
}
