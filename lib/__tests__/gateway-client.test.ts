import { afterEach, describe, expect, it, vi } from "vitest";
import { GatewayClient } from "../gateway";

class FakeWebSocket {
  static readonly OPEN = 1;
  static error = { code: "NOT_PAIRED", message: "device identity required" };
  readyState = FakeWebSocket.OPEN;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;

  constructor() {
    queueMicrotask(() => {
      this.onopen?.();
      this.receive({ type: "event", event: "connect.challenge" });
    });
  }

  send(data: string) {
    const request = JSON.parse(data) as { id: string; method: string };
    if (request.method === "connect") {
      this.receive({
        type: "res",
        id: request.id,
        ok: false,
        error: FakeWebSocket.error,
      });
    }
  }

  close() {
    this.readyState = 3;
  }

  private receive(frame: Record<string, unknown>) {
    this.onmessage?.({ data: JSON.stringify(frame) });
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("GatewayClient handshake errors", () => {
  it("reports device identity requirements separately from token failures", async () => {
    vi.stubGlobal("WebSocket", FakeWebSocket);
    FakeWebSocket.error = { code: "NOT_PAIRED", message: "device identity required" };
    const identityClient = new GatewayClient("ws://gateway.test/", "token");

    await expect(identityClient.connect()).rejects.toThrow("device identity required");
    expect(identityClient.status).toBe("identity_required");
    identityClient.disconnect();

    FakeWebSocket.error = { code: "AUTH_INVALID", message: "invalid token" };
    const tokenClient = new GatewayClient("ws://gateway.test/", "token");
    await expect(tokenClient.connect()).rejects.toThrow("invalid token");
    expect(tokenClient.status).toBe("auth_failed");
    tokenClient.disconnect();
  });
});
