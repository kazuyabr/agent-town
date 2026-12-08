/**
 * Tests for lib/gateway-resolver: cookie extraction (regression: the cookie
 * name must be interpolated, not a literal string) and per-user gateway
 * resolution against a real temp DB (matches the repo's auth.test.ts pattern).
 */

import { beforeAll, beforeEach, afterAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { IncomingMessage } from "http";

const testDir = fs.mkdtempSync(path.join(os.tmpdir(), "agent-town-gwres-"));
process.env.AGENT_TOWN_DB_DIR = testDir;

// Import after env var so the singletons pick up the temp dir
import { getDb, closeDb } from "../db";
import { createUser, createSession } from "../auth";
import { encryptSecret } from "../crypto";
import { extractSessionToken, resolveUserGateway } from "../gateway-resolver";

function fakeRequest(headers: Record<string, string>): IncomingMessage {
  // resolveUserGateway only reads req.headers — cast the structural minimum.
  return { headers } as unknown as IncomingMessage;
}

let userId = "";
let sessionToken = "";

function freshUser(withExternal?: { url: string; token?: string }) {
  const email = `gwres-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@test.local`;
  const created = createUser(email, "password123", "Resolver Tester");
  if ("error" in created) throw new Error(created.error);
  const { token } = createSession(created.id);
  userId = created.id;
  sessionToken = token;

  if (withExternal) {
    const db = getDb();
    db.prepare(
      `INSERT INTO towns (id, userId, slug, name, segment, isExternal, externalUrl, externalToken)
       VALUES (?, ?, 'external', 'External OpenClaw', 'external', 1, ?, ?)`,
    ).run(
      `town-${created.id}`,
      created.id,
      withExternal.url,
      withExternal.token ? encryptSecret(withExternal.token) : null,
    );
  }
  return created;
}

function cookieHeader(token: string): Record<string, string> {
  return { cookie: `agent-town-session=${encodeURIComponent(token)}` };
}

beforeAll(() => {
  getDb();
});

beforeEach(() => {
  const db = getDb();
  db.exec(
    "DELETE FROM task_history; DELETE FROM crew_profiles; DELETE FROM towns; DELETE FROM sessions; DELETE FROM users;",
  );
});

describe("extractSessionToken", () => {
  it("extracts the session cookie value", () => {
    expect(extractSessionToken("agent-town-session=tok-1; other=2")).toBe("tok-1");
  });

  it("decodes URI-encoded cookie values", () => {
    expect(extractSessionToken(`agent-town-session=${encodeURIComponent("a b/c")}`)).toBe("a b/c");
  });

  it("returns null without the cookie or without any header", () => {
    expect(extractSessionToken("other=1")).toBeNull();
    expect(extractSessionToken(null)).toBeNull();
    expect(extractSessionToken(undefined)).toBeNull();
  });
});

describe("resolveUserGateway", () => {
  it("returns null when there is no session cookie", () => {
    expect(resolveUserGateway(fakeRequest({}), "ws://local/", "tok")).toBeNull();
  });

  it("returns null when the session token is unknown", () => {
    expect(resolveUserGateway(fakeRequest(cookieHeader("nope")), "ws://local/", "tok")).toBeNull();
  });

  it("resolves the user's external gateway with the decrypted token", () => {
    freshUser({ url: "ws://gw.example/", token: "ext-secret" });
    const resolved = resolveUserGateway(fakeRequest(cookieHeader(sessionToken)), "ws://local/", "local-tok");
    expect(resolved).toEqual({
      userId,
      url: "ws://gw.example/",
      token: "ext-secret",
      isExternal: true,
    });
  });

  it("falls back to local defaults when the user has no external config", () => {
    freshUser();
    const resolved = resolveUserGateway(
      fakeRequest(cookieHeader(sessionToken)),
      "ws://local/",
      "local-tok",
    );
    expect(resolved).toEqual({
      userId,
      url: "ws://local/",
      token: "local-tok",
      isExternal: false,
    });
  });

  it("resolves external config with no token as undefined", () => {
    freshUser({ url: "ws://gw.example/" });
    const resolved = resolveUserGateway(fakeRequest(cookieHeader(sessionToken)), "ws://local/", "local-tok");
    expect(resolved).toMatchObject({ url: "ws://gw.example/", isExternal: true });
    expect(resolved?.token).toBeUndefined();
  });
});

afterAll(() => {
  closeDb();
  fs.rmSync(testDir, { recursive: true, force: true });
});
