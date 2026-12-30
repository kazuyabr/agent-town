/**
 * Server-side OpenClaw agent discovery.
 *
 * Reads the OpenClaw config + agent workspaces for the *global* installation
 * (no Town scope yet) and returns the independent, non-main agents. This is
 * the shared source of truth used by the admin registry sync so the 4
 * orchestrators created directly in OpenClaw are registered with
 * source='openclaw'.
 *
 * OpenClaw is never modified — this is read-only.
 */

import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { resolveAgentsDir, resolveConfigPath } from "@/lib/openclawPaths";

export interface DiscoveredAgent {
  agentId: string;
  displayName?: string;
  model?: string;
  emoji?: string;
  avatar?: string;
  soul?: string;
  /** Capabilities/capacities do agente (ex.: browser, terminal, desk, meeting, ceo, funcionario, subagent, worker). */
  capabilities?: string[];
  /** Optional workspace directory path. */
  workspace?: string;
}

const OPENCLAW_DIR = path.join(os.homedir(), ".openclaw");
const OPENCLAW_CONFIG = path.join(OPENCLAW_DIR, "openclaw.json");
const AGENTS_DIR = path.join(OPENCLAW_DIR, "agents");

/** Validate agentId: no path separators or traversal. */
export function isValidAgentId(id: string): boolean {
  return /^[a-zA-Z0-9_-]+$/.test(id) && !id.includes("..");
}

async function fileExists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function readTextFile(p: string): Promise<string | null> {
  try {
    return await fs.readFile(p, "utf-8");
  } catch {
    return null;
  }
}

/** Parse IDENTITY.md frontmatter-style fields (Name:, Emoji:, Avatar:). */
function parseIdentityMd(content: string): { name?: string; emoji?: string; avatar?: string } {
  const result: { name?: string; emoji?: string; avatar?: string } = {};
  for (const line of content.split("\n")) {
    const trimmed = line.trim();
    const match = trimmed.match(/^\*\*(\w+):\*\*\s*(.+)/);
    if (match) {
      const key = match[1].toLowerCase();
      const value = match[2].trim();
      if (key === "name") result.name = value;
      else if (key === "emoji") result.emoji = value;
      else if (key === "avatar") result.avatar = value;
    }
  }
  return result;
}

/** Extract the first ~200 chars of SOUL.md as a summary. */
function parseSoulSummary(content: string): string {
  const cleaned = content.replace(/^#.*$/gm, "").trim();
  return cleaned.length > 200 ? cleaned.slice(0, 200) + "…" : cleaned;
}

/** Normalize config agent entries: OpenClaw writes `agents.entries` as a
 *  map (id → entry) or `agents.list` as an array of { id, ... }. */
export function normalizeAgentEntries(
  raw: unknown,
): Map<
  string,
  { identity?: { name?: string; emoji?: string; avatar?: string }; model?: string; workspace?: string; capabilities?: string[] }
> {
  const out = new Map<
    string,
    {
      identity?: { name?: string; emoji?: string; avatar?: string };
      model?: string;
      workspace?: string;
      capabilities?: string[];
    }
  >();
  if (!raw) return out;
  const normalizeCaps = (entry: any): string[] | undefined => {
    const rawCaps = entry?.capabilities ?? entry?.tools ?? entry?.skills;
    if (!rawCaps) return undefined;
    if (Array.isArray(rawCaps)) {
      return rawCaps
        .map((c: unknown) => (typeof c === "string" ? c.trim() : ""))
        .filter(Boolean);
    }
    if (typeof rawCaps === "string") {
      return rawCaps
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean);
    }
    return undefined;
  };
  if (Array.isArray(raw)) {
    for (const entry of raw) {
      if (entry?.id && entry.id !== "main" && isValidAgentId(entry.id)) {
        out.set(entry.id, {
          identity: entry.identity,
          model: entry.model?.primary,
          workspace: entry.workspace,
          capabilities: normalizeCaps(entry),
        });
      }
    }
    return out;
  }
  if (typeof raw === "object") {
    for (const [id, entry] of Object.entries(raw as Record<string, any>)) {
      if (id !== "main" && isValidAgentId(id) && entry) {
        out.set(id, {
          identity: entry.identity,
          model: entry.model?.primary,
          workspace: entry.workspace,
          capabilities: normalizeCaps(entry),
        });
      }
    }
  }
  return out;
}

export async function discoverOpenClawAgents(): Promise<DiscoveredAgent[]> {
  const agents: DiscoveredAgent[] = [];
  const configPath = resolveConfigPath(undefined);
  const agentsDir = resolveAgentsDir(undefined);
  const baseDir = OPENCLAW_DIR;

  const configAgents = new Map<
    string,
    { identity?: { name?: string; emoji?: string; avatar?: string }; model?: string; workspace?: string; capabilities?: string[] }
  >();
  const agentIds = new Set<string>();

  if (await fileExists(configPath)) {
    const raw = await readTextFile(configPath);
    if (raw) {
      try {
        const config = JSON.parse(raw);
        // Prefer the `list` array; fall back to the `entries` map (object form).
        const entries = normalizeAgentEntries(config?.agents?.list ?? config?.agents?.entries);
        for (const [id, entry] of entries) {
          configAgents.set(id, entry);
          agentIds.add(id);
        }
      } catch {
        /* ignore parse errors */
      }
    }
  }

  if (await fileExists(agentsDir)) {
    const entries = await fs.readdir(agentsDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory() && entry.name !== "main" && isValidAgentId(entry.name)) {
        agentIds.add(entry.name);
      }
    }
  }

  for (const agentId of agentIds) {
    const configEntry = configAgents.get(agentId);
    const agentDir = path.join(agentsDir, agentId);
    const isSafe =
      agentDir.startsWith(baseDir + path.sep) || agentDir === baseDir;
    if (!isSafe) continue;

    let displayName = configEntry?.identity?.name ?? agentId;
    let emoji = configEntry?.identity?.emoji;
    let avatar = configEntry?.identity?.avatar;
    let soul: string | undefined;
    let identityName: string | undefined;
    let capabilities: string[] | undefined;

    const agentWorkspace = path.join(agentDir, "workspace");
    if (await fileExists(agentWorkspace)) {
      const identityPath = path.join(agentWorkspace, "IDENTITY.md");
      const identityContent = await readTextFile(identityPath);
      if (identityContent) {
        const parsed = parseIdentityMd(identityContent);
        identityName = parsed.name;
        displayName = parsed.name ?? displayName;
        emoji = parsed.emoji ?? emoji;
        avatar = parsed.avatar ?? avatar;
      }
      const soulContent = await readTextFile(path.join(agentWorkspace, "SOUL.md"));
      if (soulContent) {
        soul = parseSoulSummary(soulContent);
      }
    }

    // Capacidades vêm do config (agents.list / agents.entries) quando presentes.
    capabilities = configEntry?.capabilities;

    // Skip orphaned directories: present on disk but with no config entry
    // and no identity name (e.g. leftover "openclaw" dir) — not a real agent.
    if (!configEntry && !identityName) continue;

    agents.push({
      agentId,
      displayName,
      emoji,
      avatar,
      model: configEntry?.model,
      soul,
      capabilities,
      workspace: configEntry?.workspace ?? agentWorkspace,
    });
  }

  return agents;
}
