/**
 * Shared WebSocket proxy logic used by both dev (server.ts) and prod (server.prod.mjs) servers.
 *
 * Proxies a client WebSocket connection to an upstream gateway,
 * buffering messages during upstream connection and forwarding close codes.
 */

import { type IncomingMessage } from "http";
import type { Duplex } from "stream";
import { RawData, WebSocket, WebSocketServer } from "ws";
import { createLogger } from "./logger";
import { resolveUserGateway } from "./gateway-resolver";

const proxyLog = createLogger("WS Proxy");

const MAX_BUFFERED_MESSAGES = 100;
const UPSTREAM_CONNECT_TIMEOUT_MS = 15_000;

function isForwardableCloseCode(code: number) {
  return (
    code === 1000 ||
    (code >= 1001 && code <= 1014 && code !== 1004 && code !== 1005 && code !== 1006) ||
    (code >= 3000 && code <= 4999)
  );
}

function proxyWebSocket(clientWs: WebSocket, gatewayUrl: string, gatewayToken?: string) {
  const upstream = new WebSocket(gatewayUrl);
  const bufferedMessages: Array<{ data: RawData; isBinary: boolean }> = [];

  const connectTimeout = setTimeout(() => {
    if (upstream.readyState === WebSocket.CONNECTING) {
      proxyLog.error("upstream connection timeout");
      bufferedMessages.length = 0;
      upstream.terminate();
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.close(1011, "Gateway connection timeout");
      }
    }
  }, UPSTREAM_CONNECT_TIMEOUT_MS);

  upstream.on("open", () => {
    clearTimeout(connectTimeout);
    for (const message of bufferedMessages) {
      upstream.send(message.data, { binary: message.isBinary });
    }
    bufferedMessages.length = 0;
  });

  upstream.on("message", (data, isBinary) => {
    try {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(data, { binary: isBinary });
      }
    } catch (err) {
      proxyLog.error("send to client failed:", (err as Error).message);
    }
  });

  upstream.on("close", (code, reason) => {
    if (clientWs.readyState === WebSocket.OPEN) {
      const textReason = reason.toString();
      if (isForwardableCloseCode(code)) {
        clientWs.close(code, textReason);
      } else {
        clientWs.close();
      }
    }
  });

  upstream.on("error", (err) => {
    proxyLog.error("upstream error:", err.message);
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.close(1011, "Gateway connection error");
    }
  });

  clientWs.on("message", (data, isBinary) => {
    let forwardedData: RawData = data;
    if (!isBinary && gatewayToken) {
      try {
        const frame = JSON.parse(data.toString()) as {
          method?: string;
          params?: { auth?: { token?: string } };
        };
        if (frame.method === "connect") {
          frame.params = { ...frame.params, auth: { ...frame.params?.auth, token: gatewayToken } };
          forwardedData = Buffer.from(JSON.stringify(frame));
        }
      } catch {
        // Forward malformed or non-JSON messages unchanged.
      }
    }
    if (upstream.readyState === WebSocket.OPEN) {
      upstream.send(forwardedData, { binary: isBinary });
      return;
    }
    if (
      upstream.readyState === WebSocket.CONNECTING &&
      bufferedMessages.length < MAX_BUFFERED_MESSAGES
    ) {
      bufferedMessages.push({ data: forwardedData, isBinary });
    }
  });

  clientWs.on("close", () => {
    clearTimeout(connectTimeout);
    bufferedMessages.length = 0;
    if (upstream.readyState === WebSocket.OPEN || upstream.readyState === WebSocket.CONNECTING) {
      upstream.close();
    }
  });

  clientWs.on("error", (err) => {
    proxyLog.error("client error:", err.message);
    if (upstream.readyState === WebSocket.OPEN) {
      upstream.close();
    }
  });
}

/** Validate WebSocket upgrade origin against host header. */
function checkOrigin(req: IncomingMessage, socket: Duplex): boolean {
  const origin = req.headers.origin;
  const host = req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== host) {
        proxyLog.warn(`Rejected WS upgrade: origin ${origin} does not match host ${host}`);
        socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
        socket.destroy();
        return false;
      }
    } catch {
      proxyLog.warn(`Rejected WS upgrade: invalid origin ${origin}`);
      socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
      socket.destroy();
      return false;
    }
  }
  return true;
}

/**
 * Attach a WebSocket proxy to an HTTP server.
 * Intercepts upgrade requests to `path` and proxies them to the gateway
 * resolved for the authenticated user (external config or local default).
 * Unauthenticated upgrades are rejected with 401.
 */
export function attachWsProxy(
  server: import("http").Server,
  fallbackGatewayUrl: string,
  path = "/api/gateway",
  fallbackGatewayToken?: string,
) {
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (req, socket, head) => {
    if (req.url === path) {
      if (!checkOrigin(req, socket)) return;

      const resolved = resolveUserGateway(req, fallbackGatewayUrl, fallbackGatewayToken);
      if (!resolved) {
        proxyLog.warn(`Rejected WS upgrade: no valid session`);
        socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
        socket.destroy();
        return;
      }

      wss.handleUpgrade(req, socket as Duplex, head, (clientWs) => {
        proxyWebSocket(clientWs, resolved.url, resolved.token);
      });
    }
  });

  wss.on("error", (err) => {
    proxyLog.error("server error:", err.message);
  });
}
