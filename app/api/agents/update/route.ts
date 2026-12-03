import { NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

const OPENCLAW_DIR = path.join(os.homedir(), ".openclaw");
const OPENCLAW_CONFIG = path.join(OPENCLAW_DIR, "openclaw.json");

export async function POST(request: Request) {
  try {
    const { agentId, model } = await request.json();

    if (!agentId || !model) {
      return NextResponse.json({ error: "Missing agentId or model" }, { status: 400 });
    }

    // 1. Read openclaw.json
    let config: any = {};
    try {
      const raw = await fs.readFile(OPENCLAW_CONFIG, "utf-8");
      config = JSON.parse(raw);
    } catch {
      // ignore if not exists
    }

    // 2. Update agent model in agents.entries (OpenClaw uses entries, not list)
    const entries = config.agents?.entries ?? [];
    const existing = entries.find((a: any) => a.id === agentId);
    if (existing) {
      existing.model = model;
    } else {
      entries.push({ id: agentId, model });
    }
    config.agents = { ...config.agents, entries };

    // 3. Write back
    await fs.writeFile(OPENCLAW_CONFIG, JSON.stringify(config, null, 2));

    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
