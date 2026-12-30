import crypto from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const testDir = fs.mkdtempSync(path.join(os.tmpdir(), "agent-town-crew-"));
process.env.AGENT_TOWN_DB_DIR = testDir;

import {
  GET as GET_PROFILES,
  POST as CREATE_PROFILE,
} from "../../app/api/towns/[townId]/crew-profiles/route";
import {
  DELETE as DELETE_PROFILE,
  PATCH as PATCH_PROFILE,
} from "../../app/api/towns/[townId]/crew-profiles/[profileId]/route";
import { createSession, createUser } from "../auth";
import { closeDb, getDb } from "../db";

let ownerCookie = "";
let ownerId = "";
let otherCookie = "";
let otherId = "";

function createAccount(email: string) {
  const result = createUser(`${email}-${crypto.randomUUID()}@test.local`, "password123", email);
  if ("error" in result) throw new Error(result.error);
  return {
    id: result.id,
    cookie: `agent-town-session=${encodeURIComponent(createSession(result.id).token)}`,
  };
}

function request(pathname: string, cookie = ownerCookie, init?: RequestInit) {
  const headers = new Headers(init?.headers);
  if (cookie) headers.set("cookie", cookie);
  return new Request(`http://localhost${pathname}`, { ...init, headers });
}

function createTown(id: string, userId: string) {
  getDb()
    .prepare("INSERT INTO towns (id, userId, slug, name) VALUES (?, ?, ?, ?)")
    .run(id, userId, id, id);
}

function context(townId: string, profileId = "") {
  return { params: Promise.resolve({ townId, profileId }) };
}

beforeAll(() => {
  getDb();
});

beforeEach(() => {
  getDb().exec(
    "DELETE FROM avatars; DELETE FROM chat_messages; DELETE FROM task_history; DELETE FROM crew_profiles; DELETE FROM towns; DELETE FROM sessions; DELETE FROM users;",
  );
  const owner = createAccount("owner");
  ownerId = owner.id;
  ownerCookie = owner.cookie;
  const other = createAccount("other");
  otherId = other.id;
  otherCookie = other.cookie;
  createTown("owner-town", ownerId);
  createTown("other-town", otherId);
});

afterAll(() => {
  closeDb();
  fs.rmSync(testDir, { recursive: true, force: true });
  delete process.env.AGENT_TOWN_DB_DIR;
});

describe("/api/towns/[townId]/crew-profiles", () => {
  it("requires a session and hides another user's town", async () => {
    const unauthenticated = await GET_PROFILES(
      request("/api/towns/owner-town/crew-profiles", ""),
      context("owner-town"),
    );
    const foreign = await GET_PROFILES(
      request("/api/towns/other-town/crew-profiles"),
      context("other-town"),
    );
    expect(unauthenticated.status).toBe(401);
    expect(foreign.status).toBe(404);
  });

  it("validates fields and returns an owned profile with decoded skills", async () => {
    const invalid = await CREATE_PROFILE(
      request("/api/towns/owner-town/crew-profiles", ownerCookie, {
        method: "POST",
        body: JSON.stringify({ seatId: "seat-1", userId: otherId }),
      }),
      context("owner-town"),
    );
    expect(invalid.status).toBe(400);

    const created = await CREATE_PROFILE(
      request("/api/towns/owner-town/crew-profiles", ownerCookie, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          seatId: "seat-1",
          roleTitle: "Researcher",
          skills: ["analysis", "writing"],
          tier: "agent",
          agentId: "research-agent",
        }),
      }),
      context("owner-town"),
    );
    const createdBody = (await created.json()) as {
      profile: { id: string; seatId: string };
    };
    expect(created.status).toBe(201);

    const listed = await GET_PROFILES(
      request("/api/towns/owner-town/crew-profiles"),
      context("owner-town"),
    );
    expect(await listed.json()).toMatchObject({
      profiles: [
        {
          id: createdBody.profile.id,
          seatId: "seat-1",
          roleTitle: "Researcher",
          skills: ["analysis", "writing"],
          tier: "agent",
          agentId: "research-agent",
        },
      ],
    });
  });

  it("updates and deletes only the requested owned profile", async () => {
    const created = await CREATE_PROFILE(
      request("/api/towns/owner-town/crew-profiles", ownerCookie, {
        method: "POST",
        body: JSON.stringify({ seatId: "seat-1" }),
      }),
      context("owner-town"),
    );
    const { profile } = (await created.json()) as { profile: { id: string } };

    const foreignPatch = await PATCH_PROFILE(
      request("/api/towns/owner-town/crew-profiles/profile-1", otherCookie, {
        method: "PATCH",
        body: JSON.stringify({ roleTitle: "Hijacked" }),
      }),
      context("owner-town", profile.id),
    );
    expect(foreignPatch.status).toBe(404);

    const patched = await PATCH_PROFILE(
      request(`/api/towns/owner-town/crew-profiles/${profile.id}`, ownerCookie, {
        method: "PATCH",
        body: JSON.stringify({ roleTitle: "Lead", skills: ["planning"] }),
      }),
      context("owner-town", profile.id),
    );
    expect(patched.status).toBe(200);
    expect(await patched.json()).toMatchObject({
      profile: { id: profile.id, roleTitle: "Lead", skills: ["planning"] },
    });

    const removed = await DELETE_PROFILE(
      request(`/api/towns/owner-town/crew-profiles/${profile.id}`, ownerCookie, {
        method: "DELETE",
      }),
      context("owner-town", profile.id),
    );
    expect(removed.status).toBe(200);
    expect(
      getDb().prepare("SELECT id FROM crew_profiles WHERE id = ?").get(profile.id),
    ).toBeUndefined();
  });

  it("enforces unique seat profiles under concurrent creates", async () => {
    const responses = await Promise.all(
      Array.from({ length: 10 }, () =>
        CREATE_PROFILE(
          request("/api/towns/owner-town/crew-profiles", ownerCookie, {
            method: "POST",
            body: JSON.stringify({ seatId: "seat-unique" }),
          }),
          context("owner-town"),
        ),
      ),
    );
    expect(responses.filter((response) => response.status === 201)).toHaveLength(1);
    expect(responses.filter((response) => response.status === 409)).toHaveLength(9);
    expect(
      getDb().prepare("SELECT COUNT(*) AS count FROM crew_profiles WHERE townId = ?").get("owner-town"),
    ).toMatchObject({ count: 1 });
  });
});
