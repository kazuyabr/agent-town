/**
 * Tests for the /api/gateway-config route handlers: session enforcement,
 * URL validation, token preservation on POST, and explicit clear on DELETE.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  upsert: vi.fn(),
  clear: vi.fn(),
  normalize: vi.fn((input: unknown) => {
    const s = String(input ?? "").trim();
    if (s.startsWith("ws://") || s.startsWith("wss://")) return s;
    if (/^[\w.-]+(:\d+)?(\/.*)?$/.test(s)) return `ws://${s}/`;
    return null;
  }),
  resolve: vi.fn(),
  getSession: vi.fn(),
  getDb: vi.fn(() => ({})),
}));

vi.mock("@/lib/gateway-external", () => ({
  normalizeGatewayUrl: mocks.normalize,
  upsertExternalGateway: mocks.upsert,
  clearExternalGateway: mocks.clear,
  resolveExternalGateway: mocks.resolve,
}));

vi.mock("@/lib/db", () => ({
  getDb: mocks.getDb,
}));

vi.mock("@/lib/crypto", () => ({
  decryptSecret: vi.fn((stored: string) => `plain:${stored}`),
  encryptSecret: vi.fn((s: string) => `v1:enc:${s}`),
}));

vi.mock("@/lib/auth", () => ({
  getSessionFromRequest: mocks.getSession,
}));

const { POST, GET, DELETE } = await import("../../app/api/gateway-config/route");

function user() {
  return { id: "user-1", email: "a@b.co", name: "A", role: "user" };
}

beforeEach(() => {
  vi.resetAllMocks();
});

function post(body: unknown, authenticated = true) {
  mocks.getSession.mockReturnValue(authenticated ? user() : null);
  return POST(new Request("http://localhost/api/gateway-config", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }));
}

describe("POST /api/gateway-config", () => {
  it("rejects unauthenticated requests", async () => {
    const res = await post({ url: "ws://x" }, false);
    expect(res.status).toBe(401);
  });

  it("rejects invalid JSON with 400", async () => {
    mocks.getSession.mockReturnValue(user());
    const res = await POST(new Request("http://localhost/api/gateway-config", {
      method: "POST",
      body: "not-json{",
    }));
    expect(res.status).toBe(400);
  });

  it("rejects missing or invalid URLs with 400", async () => {
    expect((await post({})).status).toBe(400);
    mocks.normalize.mockReturnValueOnce(null);
    expect((await post({ url: "https://bad-scheme.example" })).status).toBe(400);
  });

  it("saves with a token and echoes hasToken", async () => {
    mocks.upsert.mockReturnValue({ url: "ws://10.0.0.1:18789/", hasToken: true });
    const res = await post({ url: "10.0.0.1:18789", token: "abc" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, url: "ws://10.0.0.1:18789/", hasToken: true });
    expect(mocks.upsert).toHaveBeenCalledWith(expect.anything(), "user-1", "ws://10.0.0.1:18789/", "abc");
  });

  it("passes undefined token when body omits or empties it (preserve stored)", async () => {
    mocks.upsert.mockReturnValue({ url: "ws://10.0.0.1:18789/", hasToken: true });
    await post({ url: "10.0.0.1:18789" });
    expect(mocks.upsert).toHaveBeenLastCalledWith(expect.anything(), "user-1", "ws://10.0.0.1:18789/", undefined);
    mocks.upsert.mockReset();
    await post({ url: "10.0.0.1:18789", token: "   " });
    expect(mocks.upsert).toHaveBeenLastCalledWith(expect.anything(), "user-1", "ws://10.0.0.1:18789/", undefined);
  });

  it("surfaces backend errors as 500", async () => {
    mocks.upsert.mockImplementation(() => {
      throw new Error("db down");
    });
    const res = await post({ url: "ws://x" });
    expect(res.status).toBe(500);
  });
});

describe("GET /api/gateway-config", () => {
  it("requires a session", async () => {
    mocks.getSession.mockReturnValue(null);
    const res = await GET(new Request("http://localhost/api/gateway-config"));
    expect(res.status).toBe(401);
  });
});

describe("DELETE /api/gateway-config", () => {
  it("clears the external config via the helper", async () => {
    mocks.getSession.mockReturnValue(user());
    const res = await DELETE(new Request("http://localhost/api/gateway-config", { method: "DELETE" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(mocks.clear).toHaveBeenCalledWith(expect.anything(), "user-1");
  });
});
