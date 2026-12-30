/**
 * GET  /api/towns          — list the authenticated user's towns
 * POST /api/towns          — create a town (company + segment)
 */

import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionFromRequest } from "@/lib/auth";

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

export async function GET(req: Request) {
  const user = getSessionFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = getDb();
  const rows = db
    .prepare(
      "SELECT id, slug, name, segment, isExternal, isPublic, maxCapacity, createdAt FROM towns WHERE userId = ? AND isExternal = 0 ORDER BY createdAt",
    )
    .all(user.id) as Array<{
    id: string;
    slug: string;
    name: string;
    segment: string;
    isExternal: number;
    isPublic: number;
    maxCapacity: number;
    createdAt: string;
  }>;
  const towns = rows.map((town) => ({
    ...town,
    isExternal: Boolean(town.isExternal),
    isPublic: Boolean(town.isPublic),
  }));
  return NextResponse.json({ towns });
}

export async function POST(req: Request) {
  const user = getSessionFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let parsed: unknown;
  try {
    parsed = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return NextResponse.json({ error: "Request body must be an object" }, { status: 400 });
  }
  const body = parsed as { company?: unknown; segment?: unknown; isPublic?: unknown };

  const companyName = typeof body.company === "string" ? body.company.trim() : "";
  const segmentName =
    typeof body.segment === "string" && body.segment.trim() ? body.segment.trim() : "general";
  if (!companyName) {
    return NextResponse.json({ error: "Company name is required" }, { status: 400 });
  }
  if (companyName.length > 100 || segmentName.length > 64) {
    return NextResponse.json({ error: "Company name or segment is too long" }, { status: 400 });
  }

  const companySlug = slugify(companyName);
  const segmentSlug = slugify(segmentName);
  if (!companySlug || !segmentSlug) {
    return NextResponse.json(
      { error: "Company/segment must contain letters or numbers" },
      { status: 400 },
    );
  }
  const slug = `${companySlug}-${segmentSlug}`.slice(0, 128);

  const db = getDb();
  const membership = db
    .prepare(
      "SELECT accountId FROM memberships WHERE userId = ? ORDER BY role = 'owner' DESC LIMIT 1",
    )
    .get(user.id) as { accountId: string } | undefined;
  if (!membership) {
    console.error(`User ${user.id} has no account membership while creating a town`);
    return NextResponse.json({ error: "Account setup is incomplete" }, { status: 500 });
  }

  const id = crypto.randomUUID();
  try {
    db.prepare(
      `INSERT INTO towns (id, userId, accountId, slug, name, segment, isPublic)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      user.id,
      membership.accountId,
      slug,
      companyName,
      segmentName,
      body.isPublic === true ? 1 : 0,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("UNIQUE constraint failed")) {
      return NextResponse.json(
        { error: "You already have a town with this company+segment" },
        { status: 409 },
      );
    }
    console.error("Failed to create town:", error);
    return NextResponse.json({ error: "Failed to create town" }, { status: 500 });
  }

  const row = db
    .prepare(
      "SELECT id, slug, name, segment, isExternal, isPublic, maxCapacity, createdAt FROM towns WHERE id = ?",
    )
    .get(id) as {
    id: string;
    slug: string;
    name: string;
    segment: string;
    isExternal: number;
    isPublic: number;
    maxCapacity: number;
    createdAt: string;
  };
  const town = { ...row, isExternal: Boolean(row.isExternal), isPublic: Boolean(row.isPublic) };
  return NextResponse.json({ town }, { status: 201 });
}
