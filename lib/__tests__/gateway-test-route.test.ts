/**
 * Tests for the /api/gateway-test route: it must probe the caller's
 * resolved config (ignoring the request body) and surface handshake results.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getDb: vi.fn(() => ({})),
  resolve: vi.fn(),
  probe: vi.fn(),
}));

vi.mock("@/lib/gateway-external", () => ({
  resolveExternalGateway: mocks.resolve,
  upsertExternalGateway: vi.fn(),
  clearExternalGateway: vi.fn(),
  normalizeGatewayUrl: vi.fn(),
}));

vi.mock("@/lib/gateway-handshake", () => ({
  probeGatewayHandshake: mocks.probe,
}));

vi.mock("@/lib/db", () => ({
  getDb: mocks.getDb,
}));

vi.mock("@/lib/auth", () => ({
  getSessionFromRequest: mocks.getSession,
}));

const { POST } = await import("../../app/api/gateway-test/route");

function user() {
  return { id: "user-1", email: "a@b.co", name: "A", role: "user" };
}

beforeEach(() => {
  vi.resetAllMocks();
  delete process.env.GATEWAY_URL;
  delete process.env.GATEWAY_TOKEN;
});

function post(authenticated = true) {
  mocks.getSession.mockReturnValue(authenticated ? user() : null);
  return POST(new Request("http://localhost/api/gateway-test", {
    method: "POST",
    headers: { "content-type": "application/json" },
    // Body must be ignored — the route resolves the caller's config instead.
    body: JSON.stringify({ url: "ws://attacker.example/", token: "evil" }),
  }));
}

describe("POST /api/gateway-test", () => {
  it("rejects unauthenticated requests", async () => {
    const res = await post(false);
    expect(res.status).toBe(401);
    expect(mocks.probe).not.toHaveBeenCalled();
  });

  it("probes the external config when the user has one", async () => {
    mocks.resolve.mockReturnValue({ url: "ws://gw.example/", token: "ext-token" });
    mocks.probe.mockResolvedValue({ ok: true, latencyMs: 42 });
    const res = await post();
    expect(res.status).toBe(200);
    expect(mocks.probe).toHaveBeenCalledWith("ws://gw.example/", "ext-token");
    expect(await res.json()).toEqual({ ok: true, latencyMs: 42, source: "external", url: "ws://gw.example/" });
  });

  it("probes the local default when there is no external config", async () => {
    mocks.resolve.mockReturnValue(null);
    process.env.GATEWAY_URL = "ws://127.0.0.1:18789/";
    process.env.GATEWAY_TOKEN = "local-token";
    mocks.probe.mockResolvedValue({ ok: true, latencyMs: 9 });
    const res = await post();
    expect(mocks.probe).toHaveBeenCalledWith("ws://127.0.0.1:18789/", "local-token");
    expect(await res.json()).toMatchObject({ ok: true, source: "local", url: "ws://127.0.0.1:18789/" });
  });

  it("uses built-in defaults when env is unset and config is absent", async () => {
    mocks.resolve.mockReturnValue(null);
    mocks.probe.mockResolvedValue({ ok: false, error: "Gateway unreachable" });
    const res = await post();
    expect(mocks.probe).toHaveBeenCalledWith("ws://127.0.0.1:18789/", "");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: false, error: "Gateway unreachable", source: "local" });
  });

  it("reports handshake failures with the probe error", async () => {
    mocks.resolve.mockReturnValue({ url: "ws://x/", token: "t" });
    mocks.probe.mockResolvedValue({ ok: false, latencyMs: 3, error: "invalid token" });
    const res = await post();
    expect(await res.json()).toMatchObject({ ok: false, error: "invalid token", source: "external" });
  });
});
