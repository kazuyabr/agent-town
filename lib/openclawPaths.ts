/**
 * Server-side helpers for OpenClaw filesystem layout with Town isolation.
 *
 * Town isolation (Q7): each Town (company) gets its own directory tree so
 * agent configs, workspaces and memories don't bleed across companies:
 *
 *   ~/.openclaw/                    — shared OpenClaw installation (models, gateway)
 *   ~/.openclaw/towns/<slug>/       — per-Town overrides
 *     openclaw.json                 — Town-scoped agent config (agents.entries)
 *     agents/<agentId>/workspace/   — Town-scoped agent workspaces
 *
 * Resolution order for config: towns/<slug>/openclaw.json → openclaw.json
 */

import path from "node:path";
import os from "node:os";

export const OPENCLAW_DIR = path.join(os.homedir(), ".openclaw");
export const TOWNS_DIR = path.join(OPENCLAW_DIR, "towns");

/** Validate a Town slug: lowercase alphanumeric + dashes, no traversal. */
export function isValidTownSlug(slug: string | undefined | null): slug is string {
  return typeof slug === "string" && /^[a-z0-9][a-z0-9-]*$/.test(slug) && !slug.includes("..");
}

/** Sanitize arbitrary slug input into a valid Town slug (or "main"). */
export function sanitizeTownSlug(slug: string | undefined | null): string {
  if (isValidTownSlug(slug)) return slug;
  const cleaned = (slug ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return cleaned || "main";
}

/** Directory for a given Town. */
export function townDir(slug: string): string {
  return path.join(TOWNS_DIR, sanitizeTownSlug(slug));
}

/** Town-scoped config path (may not exist — caller should fall back to global). */
export function townConfigPath(slug: string): string {
  return path.join(townDir(slug), "openclaw.json");
}

/** Global (shared) OpenClaw config path. */
export function globalConfigPath(): string {
  return path.join(OPENCLAW_DIR, "openclaw.json");
}

/**
 * Resolve the effective config path for a Town:
 * prefers the Town-scoped file, falls back to the global config.
 */
export function resolveConfigPath(slug: string | undefined | null): string {
  if (isValidTownSlug(slug)) {
    const scoped = townConfigPath(slug);
    if (require("node:fs").existsSync(scoped)) return scoped;
  }
  return globalConfigPath();
}

/** Town-scoped agents directory (may not exist). */
export function townAgentsDir(slug: string): string {
  return path.join(townDir(slug), "agents");
}

/**
 * Resolve the agents directory to scan for a Town:
 * prefers Town-scoped agents dir when it exists, falls back to global.
 */
export function resolveAgentsDir(slug: string | undefined | null): string {
  if (isValidTownSlug(slug)) {
    const scoped = townAgentsDir(slug);
    if (require("node:fs").existsSync(scoped)) return scoped;
  }
  return path.join(OPENCLAW_DIR, "agents");
}
