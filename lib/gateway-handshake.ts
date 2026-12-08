/**
 * OpenClaw gateway connectivity test: full handshake (connect.challenge →
 * connect → hello-ok) against the caller's resolved gateway config.
 *
 * `GatewayClient` owns this protocol for the app itself; the API route only
 * needs a one-shot probe, so the handshake runs on a bare WebSocket here.
 */

import type { GatewayFrame } from "./gateway-types";

const HANDSHAKE_TIMEOUT_MS = 10_000;

export interface GatewayProbeResult {
  ok: boolean;
  latencyMs: number;
  error?: string;
}

/** Structural subset of WebSocket the probe needs — keeps fakes typeable. */
export interface WebSocketLike {
  readonly url: string;
  readyState: number;
  onopen: (() => void) | null;
  onmessage: ((ev: { data: string }) => void) | null;
  onerror: (() => void) | null;
  onclose: (() => void) | null;
  send(data: string): void;
  close(): void;
}

type WebSocketFactory = (url: string) => WebSocketLike;

function defaultWebSocketFactory(url: string): WebSocketLike {
  return new WebSocket(url) as unknown as WebSocketLike;
}

function nextProbeId(): string {
  return `probe_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Probes `url` with `token` by running the real OpenClaw handshake.
 * Resolves with { ok: true, latencyMs } on hello-ok, or { ok: false, error }
 * for unreachable gateways, auth rejection, and timeouts. Never rejects and
 * never leaks timers/sockets: every outcome closes the socket and clears timers.
 */
export function probeGatewayHandshake(
  url: string,
  token: string,
  WebSocketCtor: WebSocketFactory = defaultWebSocketFactory,
  timeoutMs = HANDSHAKE_TIMEOUT_MS,
): Promise<GatewayProbeResult> {
  return new Promise((resolve) => {
    const start = Date.now();
    let ws: WebSocketLike;
    let settled = false;

    const timers: Array<ReturnType<typeof setTimeout>> = [];

    const finish = (result: Omit<GatewayProbeResult, "latencyMs">) => {
      if (settled) return;
      settled = true;
      for (const t of timers) clearTimeout(t);
      try {
        ws.close();
      } catch {
        // Socket already closed — ignore
      }
      resolve({ ...result, latencyMs: Date.now() - start });
    };

    try {
      ws = WebSocketCtor(url);
    } catch (err) {
      return resolve({ ok: false, error: err instanceof Error ? err.message : String(err), latencyMs: 0 });
    }

    const connectId = nextProbeId();

    timers.push(
      setTimeout(() => {
        finish({ ok: false, error: "Handshake timeout" });
      }, timeoutMs),
    );

    const sendAuthConnect = () => {
      ws.send(
        JSON.stringify({
          type: "req",
          id: connectId,
          method: "connect",
          params: {
            minProtocol: 4,
            maxProtocol: 4,
            client: {
              id: "gateway-test",
              displayName: "Agent Town",
              version: "1.0.0",
              platform: "web",
              mode: "backend",
              instanceId: `aw-test-${Date.now()}`,
            },
            auth: { token },
            role: "operator",
            scopes: ["operator.read", "operator.write", "operator.admin"],
            locale: "en-US",
          },
        } satisfies GatewayFrame),
      );
    };

    ws.onopen = sendAuthConnect;

    ws.onmessage = (ev: { data: string }) => {
      let frame: GatewayFrame;
      try {
        frame = JSON.parse(ev.data || "{}");
      } catch {
        return;
      }

      // Some gateways issue connect.challenge after the socket opens;
      // answer with the same auth connect frame (same id, idempotent).
      if (frame.type === "event" && frame.event === "connect.challenge") {
        sendAuthConnect();
        return;
      }

      if (frame.type === "res" && frame.id === connectId) {
        if (frame.ok && frame.payload?.type === "hello-ok") {
          const auth = frame.payload.auth as { scopes?: unknown } | undefined;
          const scopes = auth?.scopes ?? (frame.payload as { scopes?: unknown }).scopes;
          if (Array.isArray(scopes) && scopes.length > 0) {
            finish({ ok: true });
          } else {
            finish({ ok: false, error: "Gateway granted no operator scopes — check the token" });
          }
        } else {
          finish({ ok: false, error: frame.error?.message || "Gateway rejected the connection" });
        }
      }
    };

    ws.onerror = () => {
      finish({ ok: false, error: "Gateway unreachable" });
    };

    ws.onclose = () => {
      if (!settled) finish({ ok: false, error: "Connection closed before handshake" });
    };
  });
}
