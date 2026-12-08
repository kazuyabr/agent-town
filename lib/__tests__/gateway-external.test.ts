/**
 * Tests for lib/gateway-external: URL normalization, token-preserving
 * upsert, resolve and clear. Uses an isolated temp DB per run.
 */

import { beforeAll, beforeEach, afterAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const testDir = fs.mkdtempSync(path.join(os.tmpdir(), "agent-town-gwext-"));
process.env.AGENT_TOWN_DB_DIR = testDir;

// Import after env var so the singleton picks up the temp dir
import { getDb, closeDb } from "../db";
import { createUser, createSession } from "../auth";
import {
  normalizeGatewayUrl,
  upsertExternalGateway,
  resolveExternalGateway,
  clearExternalGateway,
} from "../gateway-external";

let userId = "";

function freshUser() {
  const email = `gwext-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@test.local`;
  const created = createUser(email, "password123", "GW Tester");
  if ("error" in created) throw new Error(created.error);
  createSession(created.id);
  userId = created.id;
  return created;
}

beforeAll(() => {
  getDb();
});

beforeEach(() => {
  const db = getDb();
  db.exec("DELETE FROM task_history; DELETE FROM crew_profiles; DELETE FROM towns; DELETE FROM sessions; DELETE FROM users;");
});

describe("normalizeGatewayUrl", () => {
  it("accepts ws:// and wss:// URLs", () => {
    expect(normalizeGatewayUrl("ws://127.0.0.1:18789/")).toBe("ws://127.0.0.1:18789/");
    expect(normalizeGatewayUrl("wss://gw.example.com")).toBe("wss://gw.example.com");
  });

  it("upgrades http(s):// to ws(s)://", () => {
    expect(normalizeGatewayUrl("http://10.0.0.2:18789/")).toBe("ws://10.0.0.2:18789/");
    expect(normalizeGatewayUrl("https://gw.example.com")).toBe("wss://gw.example.com");
  });

  it("expands host:port shorthand with trailing slash", () => {
    expect(normalizeGatewayUrl("192.168.1.5:18789")).toBe("ws://192.168.1.5:18789/");
    expect(normalizeGatewayUrl("192.168.1.5:18789/")).toBe("ws://192.168.1.5:18789/");
  });

  it("rejects empty, unknown-scheme and malformed input", () => {
    expect(normalizeGatewayUrl("")).toBeNull();
    expect(normalizeGatewayUrl("ftp://files.example.com")).toBeNull();
    expect(normalizeGatewayUrl("not a url")).toBeNull();
    expect(normalizeGatewayUrl(undefined)).toBeNull();
    expect(normalizeGatewayUrl(null)).toBeNull();
  });
});

describe("upsertExternalGateway", () => {
  it("creates the marker town on first save and encrypts the token", () => {
    freshUser();
    const db = getDb();
    const result = upsertExternalGateway(db, userId, "10.1.1.1:18789", "secret-token");
    expect(result).toEqual({ url: "ws://10.1.1.1:18789/", hasToken: true });

    const row = db
      .prepare("SELECT externalUrl, externalToken FROM towns WHERE userId = ? AND isExternal = 1")
      .get(userId) as { externalUrl: string; externalToken: string };
    expect(row.externalUrl).toBe("ws://10.1.1.1:18789/");
    expect(row.externalToken.startsWith("v1:")).toBe(true);
    expect(row.externalToken).not.toContain("secret-token");
  });

  it("throws on invalid URL", () => {
    freshUser();
    expect(() => upsertExternalGateway(getDb(), userId, "ftp://bad.example/")).toThrow();
  });

  it("preserves the stored token when the update omits it", () => {
    freshUser();
    const db = getDb();
    upsertExternalGateway(db, userId, "ws://first/", "old-token");
    const result = upsertExternalGateway(db, userId, "ws://second/");
    expect(result).toEqual({ url: "ws://second/", hasToken: true });

    const resolved = resolveExternalGateway(db, userId);
    expect(resolved?.url).toBe("ws://second/");
    expect(resolved?.token).toBe("old-token");
  });

  it("replaces the stored token when a new one is provided", () => {
    freshUser();
    const db = getDb();
    upsertExternalGateway(db, userId, "ws://first/", "old-token");
    upsertExternalGateway(db, userId, "ws://second/", "new-token");
    expect(resolveExternalGateway(db, userId)).toEqual({ url: "ws://second/", token: "new-token" });
  });

  it("stores no token when none has ever been provided", () => {
    freshUser();
    const db = getDb();
    const result = upsertExternalGateway(db, userId, "ws://none/");
    expect(result.hasToken).toBe(false);
    expect(resolveExternalGateway(db, userId)).toEqual({ url: "ws://none/", token: undefined });
  });
});

describe("resolveExternalGateway", () => {
  it("returns null when the user has no external config", () => {
    freshUser();
    expect(resolveExternalGateway(getDb(), userId)).toBeNull();
  });

  it("stores encrypted, decryptable secrets", () => {
    freshUser();
    const db = getDb();
    upsertExternalGateway(db, userId, "ws://enc/", "abc123xyz");
    const row = db
      .prepare("SELECT externalToken FROM towns WHERE userId = ?")
      .get(userId) as { externalToken: string };
    expect(row.externalToken).toContain("v1:");
    expect(row.externalToken).not.toContain("abc123xyz");
  });
});

describe("clearExternalGateway", () => {
  it("resets the external config back to local mode", () => {
    freshUser();
    const db = getDb();
    upsertExternalGateway(db, userId, "ws://cleared/", "token");
    clearExternalGateway(db, userId);
    expect(resolveExternalGateway(db, userId)).toBeNull();
    const row = db
      .prepare("SELECT externalUrl, externalToken, isExternal FROM towns WHERE userId = ?")
      .get(userId) as { externalUrl: string | null; externalToken: string | null; isExternal: number };
    expect(row).toMatchObject({ externalUrl: null, externalToken: null, isExternal: 0 });
  });
});

afterAll(() => {
  closeDb();
  fs.rmSync(testDir, { recursive: true, force: true });
});
