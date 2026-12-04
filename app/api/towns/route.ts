/**
 * GET  /api/towns          — list the authenticated user's towns
 * POST /api/towns          — create a town (company + segment, Q25)
 *
 * Slug format: <company>-<segment> (Q25). External OpenClaw config (Q10)
 * is accepted but stored for later phases; credentials never returned.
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
  const towns = db
    .prepare(
      "SELECT id, slug, name, segment, isExternal, createdAt FROM towns WHERE userId = ? ORDER BY createdAt",
    )
    .all(user.id);
  return NextResponse.json({ towns });
}

export async function POST(req: Request) {
  const user = getSessionFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { company, segment, externalUrl, externalToken } = await req.json();
    const companyName = String(company ?? "").trim();
    const segmentName = String(segment ?? "general").trim() || "general";
    if (!companyName) {
      return NextResponse.json({ error: "Company name is required" }, { status: 400 });
    }

    const slug = `${slugify(companyName)}-${slugify(segmentName)}`;
    if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) {
      return NextResponse.json({ error: "Company/segment produce an invalid slug" }, { status: 400 });
    }

    const db = getDb();
    const existing = db
      .prepare("SELECT id FROM towns WHERE userId = ? AND slug = ?")
      .get(user.id, slug);
    if (existing) {
      return NextResponse.json({ error: "You already have a town with this company+segment" }, { status: 409 });
    }

    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO towns (id, userId, slug, name, segment, isExternal, externalUrl, externalToken)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      user.id,
      slug,
      companyName,
      segmentName,
      externalUrl ? 1 : 0,
      externalUrl ?? null,
      // Placeholder — encrypted-at-rest storage lands with Q10's settings phase
      externalToken ?? null,
    );

    const town = db
      .prepare("SELECT id, slug, name, segment, isExternal, createdAt FROM towns WHERE id = ?")
      .get(id);
    return NextResponse.json({ town }, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
