/**
 * Tests for lib/gateway-handshake using a fake WebSocket that speaks the
 * OpenClaw frame protocol (connect → connect.challenge → hello-ok).
 */

import { describe, expect, it } from "vitest";
import { probeGatewayHandshake } from "../gateway-handshake";

/**
 * Minimal WebSocket double. Construction mirrors the real WebSocket: the
 * "open" event (onopen) fires on the next microtask, before the
 * server-side `dispatch` callback that simulates the gateway.
 */
class FakeWebSocket {
  static readonly OPEN = 1;
  readonly url: string;
  readonly sent: string[] = [];
  closed = false;
  readyState = FakeWebSocket.OPEN;
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;

  constructor(url: string, private dispatch: (fake: FakeWebSocket) => void) {
    this.url = url;
    queueMicrotask(() => {
      this.onopen?.();
      this.dispatch(this);
    });
  }

  send(data: string) {
    this.sent.push(data);
  }

  close() {
    this.closed = true;
  }

  /** Queue a server frame for the probe's onmessage handler. */
  receive(payload: Record<string, unknown>) {
    this.onmessage?.({ data: JSON.stringify(payload) });
  }

  emitClose() {
    this.onclose?.();
  }

  emitError() {
    this.onerror?.();
  }

  /** Parsed connect frames the probe has sent so far. */
  connectFrames() {
    return this.sent
      .map((s) => JSON.parse(s))
      .filter((f) => f.method === "connect");
  }
}

async function run(
  dispatch: (fake: FakeWebSocket) => void,
  timeoutMs = 10_000,
): Promise<Awaited<ReturnType<typeof probeGatewayHandshake>>> {
  const ctor = (url: string) => new FakeWebSocket(url, dispatch);
  return probeGatewayHandshake("ws://fake:1/", "tok", ctor, timeoutMs);
}

describe("probeGatewayHandshake", () => {
  it("waits for connect.challenge before sending connect", async () => {
    const fakeRef: FakeWebSocket[] = [];
    await run((fake) => {
      fakeRef.push(fake);
      expect(fake.connectFrames()).toHaveLength(0);
      fake.receive({ type: "event", event: "connect.challenge" });
      const id = fake.connectFrames()[0].id;
      fake.receive({
        type: "res",
        id,
        ok: true,
        payload: { type: "hello-ok", auth: { scopes: ["operator.read", "operator.write"] } },
      });
    });
    expect(fakeRef[0].connectFrames()).toHaveLength(1);
  });

  it("succeeds on connect.challenge → connect → hello-ok", async () => {
    const result = await run((fake) => {
      fake.receive({ type: "event", event: "connect.challenge" });
      const id = fake.connectFrames()[0].id;
      fake.receive({
        type: "res",
        id,
        ok: true,
        payload: { type: "hello-ok", auth: { scopes: ["operator.read", "operator.write"] } },
      });
    });
    expect(result.ok).toBe(true);
    expect(result.error).toBeUndefined();
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it("sends the auth-bearing connect frame and reports latency", async () => {
    const fakeRef: FakeWebSocket[] = [];
    await run((fake) => {
      fakeRef.push(fake);
      fake.receive({ type: "event", event: "connect.challenge" });
      const id = fake.connectFrames()[0].id;
      fake.receive({
        type: "res",
        id,
        ok: true,
        payload: { type: "hello-ok", auth: { scopes: ["operator.admin"] } },
      });
    });
    const frame = fakeRef[0].connectFrames()[0];
    expect(frame.params.auth).toEqual({ token: "tok" });
    expect(frame.params.client.id).toBe("gateway-client");
    expect(frame.params.role).toBe("operator");
    expect(frame.params.minProtocol).toBe(4);
    expect(frame.params.maxProtocol).toBe(4);
    expect(frame.params.scopes).toEqual(["operator.read", "operator.write", "operator.admin"]);
  });

  it("ignores duplicate connect.challenge events after sending connect", async () => {
    const fakeRef: FakeWebSocket[] = [];
    await run((fake) => {
      fakeRef.push(fake);
      fake.receive({ type: "event", event: "connect.challenge" });
      fake.receive({ type: "event", event: "connect.challenge" });
      const frames = fake.connectFrames();
      const id = frames[0].id;
      expect(frames.length).toBe(1);
      fake.receive({
        type: "res",
        id,
        ok: true,
        payload: { type: "hello-ok", auth: { scopes: ["operator.read"] } },
      });
    });
    expect(fakeRef[0].connectFrames().every((f) => JSON.stringify(f.params.auth) === JSON.stringify({ token: "tok" }))).toBe(true);
  });

  it("reports gateway rejection with the server error message", async () => {
    const result = await run((fake) => {
      fake.receive({ type: "event", event: "connect.challenge" });
      const id = fake.connectFrames()[0].id;
      fake.receive({
        type: "res",
        id,
        ok: false,
        error: { code: "AUTH_INVALID", message: "invalid token" },
      });
    });
    expect(result).toMatchObject({ ok: false, error: "invalid token" });
  });

  it("fails when the gateway grants no operator scopes", async () => {
    const result = await run((fake) => {
      fake.receive({ type: "event", event: "connect.challenge" });
      const id = fake.connectFrames()[0].id;
      fake.receive({
        type: "res",
        id,
        ok: true,
        payload: { type: "hello-ok", auth: { scopes: [] } },
      });
    });
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/no operator scopes/i);
  });

  it("fails when the connection closes before the handshake", async () => {
    const result = await run((fake) => {
      fake.emitClose();
    });
    expect(result).toMatchObject({ ok: false, error: "Connection closed before handshake" });
  });

  it("fails on transport error", async () => {
    const result = await run((fake) => {
      fake.emitError();
    });
    expect(result).toMatchObject({ ok: false, error: "Gateway unreachable" });
  });

  it("times out when the gateway never answers", async () => {
    const result = await run(() => {}, 30);
    expect(result).toMatchObject({ ok: false, error: "Handshake timeout" });
    expect(result.latencyMs).toBeGreaterThanOrEqual(30);
  });

  it("ignores unrelated frames and resolves on the matching res", async () => {
    const result = await run((fake) => {
      fake.receive({ type: "event", event: "chat", payload: {} });
      fake.receive({ type: "event", event: "connect.challenge" });
      const id = fake.connectFrames()[0].id;
      fake.receive({
        type: "res",
        id,
        ok: true,
        payload: { type: "hello-ok", auth: { scopes: ["operator.read"] } },
      });
    });
    expect(result.ok).toBe(true);
  });
});
