import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionFromRequest } from "@/lib/auth";
import { parseCrewProfileFields, serializeCrewProfile } from "@/lib/crew-profiles";

type RouteContext = { params: Promise<{ townId: string; profileId: string }> };

const columns: Record<string, string> = {
  seatId: "seatId",
  roleTitle: "roleTitle",
  description: "description",
  skills: "skills",
  reportingTo: "reportingTo",
  personality: "personality",
  modelPreference: "modelPreference",
  tier: "tier",
  agentId: "agentId",
};

export async function PATCH(req: Request, { params }: RouteContext) {
  const user = getSessionFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { townId, profileId } = await params;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = parseCrewProfileFields(body, true);
  if (!parsed.fields) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const entries = Object.entries(parsed.fields);
  const assignments = entries.map(([field]) => `${columns[field]} = ?`);
  const values = entries.map(([field, value]) =>
    field === "skills" ? JSON.stringify(value) : value,
  );
  const db = getDb();
  try {
    const result = db
      .prepare(
        `UPDATE crew_profiles
         SET ${assignments.join(", ")}, updatedAt = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id = ? AND townId = ?
           AND EXISTS (SELECT 1 FROM towns WHERE towns.id = ? AND towns.userId = ? AND towns.isExternal = 0)`,
      )
      .run(...values, profileId, townId, townId, user.id);
    if (result.changes === 0) {
      return NextResponse.json({ error: "Crew profile not found" }, { status: 404 });
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes("UNIQUE constraint failed")) {
      return NextResponse.json({ error: "A crew profile already exists for this seat" }, { status: 409 });
    }
    console.error("Failed to update crew profile:", error);
    return NextResponse.json({ error: "Failed to update crew profile" }, { status: 500 });
  }

  const row = db
    .prepare(
      `SELECT id, seatId, roleTitle, description, skills, reportingTo, personality,
              modelPreference, tier, agentId, updatedAt
       FROM crew_profiles WHERE id = ? AND townId = ?`,
    )
    .get(profileId, townId);
  try {
    return NextResponse.json({
      profile: serializeCrewProfile(row as Parameters<typeof serializeCrewProfile>[0]),
    });
  } catch (error) {
    console.error("Failed to read updated crew profile:", error);
    return NextResponse.json({ error: "Stored crew profile data is invalid" }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: RouteContext) {
  const user = getSessionFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { townId, profileId } = await params;
  const result = getDb()
    .prepare(
      `DELETE FROM crew_profiles
       WHERE id = ? AND townId = ?
         AND EXISTS (SELECT 1 FROM towns WHERE towns.id = ? AND towns.userId = ? AND towns.isExternal = 0)`,
    )
    .run(profileId, townId, townId, user.id);
  if (result.changes === 0) {
    return NextResponse.json({ error: "Crew profile not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
