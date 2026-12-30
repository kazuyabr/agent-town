import crypto from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const testDir = fs.mkdtempSync(path.join(os.tmpdir(), "agent-town-towns-"));
process.env.AGENT_TOWN_DB_DIR = testDir;

import { GET, POST } from "../../app/api/towns/route";
import { DELETE as DELETE_BY_ID } from "../../app/api/towns/[townId]/route";
import { createSession, createUser } from "../auth";
import { closeDb, getDb } from "../db";

let cookie = "";
let userId = "";

function createAuthenticatedUser() {
  const result = createUser(`town-${crypto.randomUUID()}@test.local`, "password123", "Town Tester");
  if ("error" in result) throw new Error(result.error);
  userId = result.id;
  cookie = `agent-town-session=${encodeURIComponent(createSession(result.id).token)}`;
}

function request(pathname: string, init?: RequestInit) {
  const headers = new Headers(init?.headers);
  headers.set("cookie", cookie);
  return new Request(`http://localhost${pathname}`, { ...init, headers });
}

beforeAll(() => {
  getDb();
});

beforeEach(() => {
  const db = getDb();
  db.exec(
    "DELETE FROM avatars; DELETE FROM chat_messages; DELETE FROM task_history; DELETE FROM crew_profiles; DELETE FROM towns; DELETE FROM sessions; DELETE FROM users; DELETE FROM accounts;",
  );
  createAuthenticatedUser();
});

afterAll(() => {
  closeDb();
  fs.rmSync(testDir, { recursive: true, force: true });
  delete process.env.AGENT_TOWN_DB_DIR;
});

describe("/api/towns", () => {
  it("rejects malformed or non-object JSON", async () => {
    const invalidJson = await POST(request("/api/towns", { method: "POST", body: "{" }));
    const invalidShape = await POST(
      request("/api/towns", { method: "POST", body: JSON.stringify(null) }),
    );
    expect(invalidJson.status).toBe(400);
    expect(invalidShape.status).toBe(400);
  });

  it("creates a company town without accepting gateway credentials", async () => {
    const response = await POST(
      request("/api/towns", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          company: "Café North",
          segment: "Research",
          isPublic: true,
          externalUrl: "ws://untrusted.example",
          externalToken: "must-not-be-saved",
        }),
      }),
    );
    const body = (await response.json()) as {
      town: { id: string; slug: string; isPublic: boolean };
    };
    expect(response.status).toBe(201);
    expect(body.town).toMatchObject({ slug: "cafe-north-research", isPublic: true });

    const row = getDb()
      .prepare("SELECT accountId, isExternal, externalUrl, externalToken FROM towns WHERE id = ?")
      .get(body.town.id) as {
      accountId: string;
      isExternal: number;
      externalUrl: string | null;
      externalToken: string | null;
    };
    const membership = getDb()
      .prepare("SELECT accountId FROM memberships WHERE userId = ?")
      .get(userId) as { accountId: string } | undefined;
    expect(row).toEqual({
      accountId: membership?.accountId,
      isExternal: 0,
      externalUrl: null,
      externalToken: null,
    });
  });

  it("excludes external gateway marker rows from the company list", async () => {
    getDb()
      .prepare(
        "INSERT INTO towns (id, userId, slug, name, segment, isExternal) VALUES (?, ?, ?, ?, ?, 1)",
      )
      .run("external", userId, "__external_gateway__", "Gateway", "external");
    const response = await GET(request("/api/towns"));
    expect(await response.json()).toEqual({ towns: [] });
  });

  it("deletes only an owned town and its dependent world data", async () => {
    const townId = "owned-town";
    const db = getDb();
    db.prepare("INSERT INTO towns (id, userId, slug, name) VALUES (?, ?, ?, ?)").run(
      townId,
      userId,
      "owned-town",
      "Owned Town",
    );
    db.prepare("INSERT INTO avatars (id, userId, townId) VALUES (?, ?, ?)").run(
      "avatar-1",
      userId,
      townId,
    );
    db.prepare("INSERT INTO chat_messages (id, senderId, townId, content) VALUES (?, ?, ?, ?)").run(
      "message-1",
      userId,
      townId,
      "hello",
    );

    const response = await DELETE_BY_ID(request(`/api/towns/${townId}`, { method: "DELETE" }), {
      params: Promise.resolve({ townId }),
    });
    expect(response.status).toBe(200);
    expect(db.prepare("SELECT id FROM towns WHERE id = ?").get(townId)).toBeUndefined();
    expect(db.prepare("SELECT id FROM avatars WHERE id = ?").get("avatar-1")).toBeUndefined();
    expect(
      db.prepare("SELECT id FROM chat_messages WHERE id = ?").get("message-1"),
    ).toBeUndefined();

    const forbidden = await DELETE_BY_ID(request("/api/towns/other", { method: "DELETE" }), {
      params: Promise.resolve({ townId: "other" }),
    });
    expect(forbidden.status).toBe(404);
  });
});
