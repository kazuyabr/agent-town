/**
 * Custom Next.js dev server with WebSocket proxy.
 *
 * Proxies ws://localhost:3123/api/gateway → ws://GATEWAY_URL
 * so the browser never needs to connect to the gateway directly.
 */

import { createServer, type IncomingMessage, type ServerResponse } from "http";
import { readFileSync } from "fs";
import os from "os";
import path from "path";
import next from "next";
import { createLogger } from "./lib/logger";
import { attachWsProxy } from "./lib/ws-proxy";
import {
  attachAuggieBridge,
  dispatchToWorker,
  validateDispatchSecret,
  setWorkerRoster,
} from "./lib/auggie-bridge";
import { resolveUserGateway } from "./lib/gateway-resolver";

const log = createLogger("Server");

function parsePortValue(value: string | undefined): number | undefined {
  if (!value) {
    return undefined;
  }

  const port = Number.parseInt(value, 10);
  return Number.isInteger(port) && port > 0 ? port : undefined;
}

function resolvePort(argv: string[], envPort: string | undefined): number {
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === "--port") {
      return parsePortValue(argv[index + 1]) ?? parsePortValue(envPort) ?? 3123;
    }

    if (arg.startsWith("--port=")) {
      return parsePortValue(arg.slice("--port=".length)) ?? parsePortValue(envPort) ?? 3123;
    }
  }

  return parsePortValue(envPort) ?? 3123;
}

const dev = process.env.NODE_ENV !== "production";
const port = resolvePort(process.argv.slice(2), process.env.PORT);
const nextDevInstanceDir = dev ? `.next/dev-instance-${process.pid}` : undefined;
const GATEWAY_URL = process.env.GATEWAY_URL ?? "ws://127.0.0.1:18789/";
const AGENT_PROVIDER = process.env.AGENT_PROVIDER ?? "openclaw";

function loadLocalGatewayToken(): string | undefined {
  if (process.env.GATEWAY_TOKEN) return process.env.GATEWAY_TOKEN;
  try {
    const configPath = path.join(os.homedir(), ".openclaw", "openclaw.json");
    const config = JSON.parse(readFileSync(configPath, "utf8")) as {
      gateway?: { auth?: { token?: unknown } };
    };
    return typeof config.gateway?.auth?.token === "string"
      ? config.gateway.auth.token
      : undefined;
  } catch {
    return undefined;
  }
}

const GATEWAY_TOKEN = loadLocalGatewayToken();
if (GATEWAY_TOKEN) process.env.GATEWAY_TOKEN = GATEWAY_TOKEN;
// Expose provider to Next.js client code (compiled on-demand in dev)
process.env.NEXT_PUBLIC_AGENT_PROVIDER = AGENT_PROVIDER;

if (nextDevInstanceDir) {
  process.env.AGENT_TOWN_NEXT_DIST_DIR = nextDevInstanceDir;
}

const app = next({ dev });
const handle = app.getRequestHandler();

// ── Internal dispatch endpoint for MCP tool → auggie bridge ──

function handleDispatch(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== "POST") {
    res.writeHead(405, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Method not allowed" }));
    return;
  }

  // Only accept requests from localhost
  const remoteIp = req.socket.remoteAddress;
  if (remoteIp !== "127.0.0.1" && remoteIp !== "::1" && remoteIp !== "::ffff:127.0.0.1") {
    res.writeHead(403, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Forbidden" }));
    return;
  }

  const secret = req.headers["x-dispatch-secret"] as string | undefined;
  if (!secret || !validateDispatchSecret(secret)) {
    res.writeHead(401, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Invalid dispatch secret" }));
    return;
  }

  let body = "";
  req.on("data", (chunk: Buffer) => {
    body += chunk.toString();
  });
  req.on("end", () => {
    try {
      const { seatId, task } = JSON.parse(body);
      if (!seatId || !task) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "seatId and task are required" }));
        return;
      }

      dispatchToWorker(seatId, task)
        .then((result) => {
          res.writeHead(result.error ? 500 : 200, { "Content-Type": "application/json" });
          res.end(JSON.stringify(result));
        })
        .catch((err: Error) => {
          res.writeHead(500, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: err.message }));
        });
    } catch {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Invalid JSON body" }));
    }
  });
}

// ── Seat config sync for auggie worker roster ──

function handleSeatSync(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== "POST") {
    res.writeHead(405);
    res.end();
    return;
  }
  let body = "";
  req.on("data", (chunk: Buffer) => {
    body += chunk.toString();
  });
  req.on("end", () => {
    try {
      const { seats } = JSON.parse(body);
      if (Array.isArray(seats)) {
        setWorkerRoster(
          seats
            .filter((s: { assigned?: boolean }) => s.assigned)
            .map((s: { seatId: string; label: string; roleTitle?: string }) => ({
              seatId: s.seatId,
              label: s.label,
              roleTitle: s.roleTitle,
            })),
        );
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
    } catch {
      res.writeHead(400);
      res.end();
    }
  });
}

app
  .prepare()
  .then(() => {
    const server = createServer((req, res) => {
      // Intercept internal API routes before Next.js
      if (AGENT_PROVIDER === "auggie") {
        if (req.url === "/api/internal/dispatch") {
          handleDispatch(req, res);
          return;
        }
        if (req.url === "/api/internal/seat-sync") {
          handleSeatSync(req, res);
          return;
        }
      }
      handle(req, res);
    });

    server.on("error", (err: NodeJS.ErrnoException) => {
      if (err.code === "EADDRINUSE") {
        log.error(`Port ${port} is already in use; another process is listening on the same port.`);
      }
      log.error("HTTP server error:", err);
      process.exit(1);
    });

    if (AGENT_PROVIDER === "auggie") {
      attachAuggieBridge(server);
    } else {
      // The ws-proxy resolves the user's gateway dynamically per upgrade request
      attachWsProxy(server, GATEWAY_URL, "/api/gateway", GATEWAY_TOKEN);
    }

    server.listen(port, () => {
      log.info(`Ready on http://localhost:${port}`);
      log.info(`PID: ${process.pid}`);
      if (AGENT_PROVIDER === "auggie") {
        log.info(`Provider: Auggie (bridging via auggie CLI)`);
      } else {
        log.info(`Gateway proxy: ws://localhost:${port}/api/gateway → ${GATEWAY_URL}`);
      }
    });
  })
  .catch((err) => {
    log.error("Failed to prepare Next.js:", err);
    process.exit(1);
  });
