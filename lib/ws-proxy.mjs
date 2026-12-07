/**
 * Shared WebSocket proxy logic (ESM version for production server).
 * This is a JS mirror of ws-proxy.ts for use in server.prod.mjs
 * where TypeScript is not available.
 */

const MAX_BUFFERED_MESSAGES = 100;
const UPSTREAM_CONNECT_TIMEOUT_MS = 15_000;

const isProd = process.env.NODE_ENV === "production";
const prefix = "[WS Proxy]";
import { resolveUserGateway } from "./gateway-resolver.mjs";

const proxyLog = {
  debug: isProd ? () => {} : console.debug.bind(console, prefix),
  info: isProd ? () => {} : console.info.bind(console, prefix),
  warn: console.warn.bind(console, prefix),
  error: console.error.bind(console, prefix),
};

function isForwardableCloseCode(code) {
  return (
    code === 1000 ||
    (code >= 1001 && code <= 1014 && code !== 1004 && code !== 1005 && code !== 1006) ||
    (code >= 3000 && code <= 4999)
  );
}

function proxyWebSocket(WebSocket, clientWs, gatewayUrl, gatewayToken) {
  const upstream = new WebSocket(gatewayUrl);
  const bufferedMessages = [];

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
      proxyLog.error("send to client failed:", err.message);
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
    let forwardedData = data;
    if (!isBinary && gatewayToken) {
      try {
        const frame = JSON.parse(data.toString());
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

function checkOrigin(req, socket) {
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
 * Resolves the authenticated user's gateway (external config or local
 * default) per upgrade request; rejects unauthenticated upgrades with 401.
 * @param {import("http").Server} server
 * @param {typeof import("ws").WebSocket} WebSocket - WebSocket constructor
 * @param {typeof import("ws").WebSocketServer} WebSocketServer - WebSocketServer constructor
 * @param {string} fallbackGatewayUrl
 * @param {string} [path="/api/gateway"]
 * @param {string} [fallbackGatewayToken]
 */
export function attachWsProxy(
  server,
  WebSocket,
  WebSocketServer,
  fallbackGatewayUrl,
  path = "/api/gateway",
  fallbackGatewayToken,
) {
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (req, socket, head) => {
    if (req.url === path) {
      if (!checkOrigin(req, socket)) return;

      const resolved = resolveUserGateway(req, fallbackGatewayUrl, fallbackGatewayToken);
      if (!resolved) {
        proxyLog.warn("Rejected WS upgrade: no valid session");
        socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
        socket.destroy();
        return;
      }

      wss.handleUpgrade(req, socket, head, (clientWs) => {
        proxyWebSocket(WebSocket, clientWs, resolved.url, resolved.token);
      });
    }
  });

  wss.on("error", (err) => {
    proxyLog.error("server error:", err.message);
  });
}


