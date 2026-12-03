import { NextResponse } from "next/server";
import fs from "node:fs/promises";
import { sanitizeTownSlug, resolveConfigPath, townConfigPath, townDir } from "@/lib/openclawPaths";

/**
 * POST /api/agents/update
 * Body: { agentId, model, town? }
 *
 * Persists a model change for an agent into the OpenClaw config.
 * When a Town slug is provided, the change is written to the Town-scoped
 * config (~/.openclaw/towns/<slug>/openclaw.json), creating it if needed;
 * otherwise the global config is updated. Uses agents.entries (real format).
 */
export async function POST(request: Request) {
  try {
    const { agentId, model, town } = await request.json();

    if (!agentId || !model) {
      return NextResponse.json({ error: "Missing agentId or model" }, { status: 400 });
    }

    const townSlug = sanitizeTownSlug(town);
    const globalPath = resolveConfigPath(townSlug);
    const targetPath =
      town && townSlug !== "main" ? townConfigPath(townSlug) : globalPath;

    // 1. Read the effective config (Town-scoped if it exists, else global)
    let config: any = {};
    try {
      const raw = await fs.readFile(targetPath, "utf-8");
      config = JSON.parse(raw);
    } catch {
      // Start from the global config when creating a fresh Town config
      try {
        const raw = await fs.readFile(globalPath, "utf-8");
        config = JSON.parse(raw);
      } catch {
        // ignore if neither exists
      }
    }

    // 2. Update agent model in agents.entries (OpenClaw uses entries, not list)
    const entries = Array.isArray(config.agents?.entries) ? config.agents.entries : [];
    const existing = entries.find((a: any) => a.id === agentId);
    if (existing) {
      existing.model = model;
    } else {
      entries.push({ id: agentId, model });
    }
    config.agents = { ...config.agents, entries };

    // 3. Ensure the Town directory exists and write back
    if (targetPath !== globalPath) {
      await fs.mkdir(townDir(townSlug), { recursive: true });
    }
    await fs.writeFile(targetPath, JSON.stringify(config, null, 2));

    return NextResponse.json({ success: true, path: targetPath });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
