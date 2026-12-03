/**
 * GET /api/models
 *
 * Returns a flat list of model ids available in the user's OpenClaw configuration.
 * Reads ~/.openclaw/openclaw.json → models.providers[*].models[*].id
 * Caches in memory for 60s to avoid disk thrashing.
 */

import { NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

const OPENCLAW_CONFIG = path.join(os.homedir(), ".openclaw", "openclaw.json");

let modelCache: { ids: string[]; at: number } | null = null;
const CACHE_TTL = 60_000;

async function readModels(): Promise<string[]> {
  if (modelCache && Date.now() - modelCache.at < CACHE_TTL) {
    return modelCache.ids;
  }

  let raw: string;
  try {
    raw = await fs.readFile(OPENCLAW_CONFIG, "utf-8");
  } catch {
    return [];
  }

  let cfg: any;
  try {
    cfg = JSON.parse(raw);
  } catch {
    return [];
  }

  const ids = new Set<string>();
  const providers = cfg?.models?.providers;
  if (providers && typeof providers === "object") {
    for (const p of Object.values(providers)) {
      const arr = (p as any)?.models;
      if (Array.isArray(arr)) {
        for (const m of arr) {
          if (typeof m?.id === "string" && m.id.trim()) {
            ids.add(m.id.trim());
          }
        }
      }
    }
  }

  const sorted = Array.from(ids).sort((a, b) => a.localeCompare(b));
  modelCache = { ids: sorted, at: Date.now() };
  return sorted;
}

export async function GET() {
  const ids = await readModels();
  return NextResponse.json({ models: ids });
}
