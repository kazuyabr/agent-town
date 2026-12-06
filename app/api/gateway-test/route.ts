/**
 * POST /api/gateway-test
 *
 * Tests connectivity to an external OpenClaw gateway by attempting a
 * WebSocket handshake with the provided URL and token.
 *
 * Body: { url: string, token?: string }
 * Returns: { ok: true, latencyMs: number } or { ok: false, error: string }
 */

import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";

export async function POST(req: Request) {
  const user = getSessionFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { url, token } = await req.json();
    const gatewayUrl = String(url ?? "").trim();
    const gatewayToken = String(token ?? "");

    if (!gatewayUrl) {
      return NextResponse.json({ error: "URL is required" }, { status: 400 });
    }

    // Validate and normalize URL
    let normalized: string;
    try {
      const parsed = new URL(gatewayUrl);
      if (parsed.protocol === "ws:" || parsed.protocol === "wss:") {
        normalized = gatewayUrl;
      } else if (/^[\w.-]+(:\d+)?(\/.*)?$/.test(gatewayUrl)) {
        normalized = `ws://${gatewayUrl}${gatewayUrl.endsWith("/") ? "" : "/"}`;
      } else {
        return NextResponse.json({ error: "URL must be ws://host:port or host:port" }, { status: 400 });
      }
    } catch {
      return NextResponse.json({ error: "Invalid gateway URL" }, { status: 400 });
    }

    // Attempt WebSocket handshake with timeout
    const start = Date.now();
    let ws: WebSocket | null = null;
    let success = false;
    let errorMsg = "";

    try {
      ws = new WebSocket(normalized);

      await new Promise<void>((resolve, reject) => {
        if (!ws) return reject(new Error("WebSocket not created"));

        const timeout = setTimeout(() => {
          if (!success) {
            ws?.close();
            reject(new Error("Handshake timeout (5s)"));
          }
        }, 5000);

        ws.onopen = () => {
          success = true;
          clearTimeout(timeout);
          resolve();
        };

        ws.onerror = (event) => {
          clearTimeout(timeout);
          reject(new Error("WebSocket connection failed"));
        };

        ws.onclose = () => {
          clearTimeout(timeout);
          if (!success) {
            reject(new Error("Connection closed before handshake"));
          }
        };
      });

      // If connected, try a minimal handshake frame
      if (success && ws) {
        try {
          ws.send(JSON.stringify({
            method: "connect",
            params: { auth: { token: gatewayToken || undefined } },
            id: `test-${Date.now()}`,
          }));

          // Wait briefly for hello-ok or error
          await new Promise<void>((resolve, reject) => {
            if (!ws) return reject(new Error("WS closed"));
            ws.onmessage = (event) => {
              try {
                const frame = JSON.parse(event.data);
                if (frame.method === "hello-ok" || frame.result?.ok) {
                  resolve();
                } else if (frame.error) {
                  reject(new Error(frame.error.message || "Gateway error"));
                } else {
                  // Any response is good enough for connectivity test
                  resolve();
                }
              } catch {
                resolve();
              }
            };
            ws.onclose = () => resolve();
            ws.onerror = () => reject(new Error("WS error during handshake"));
            setTimeout(() => resolve(), 3000); // short wait for response
          });
        } catch {
          // handshake attempt failed, but connection was established
        }
      }

      const latencyMs = Date.now() - start;
      return NextResponse.json({ ok: true, latencyMs, url: normalized });

    } catch (err) {
      return NextResponse.json(
        { ok: false, error: String(err) },
        { status: 500 }
      );
    } finally {
      try { ws?.close(); } catch {}
    }
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
