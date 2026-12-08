/**
 * POST /api/gateway-test
 *
 * Probes the caller's resolved gateway config with the real OpenClaw
 * handshake (connect.challenge → connect → hello-ok). The body is ignored —
 * it always tests what the caller will actually connect to: their stored
 * external config, or the local default (env fallbacks included).
 *
 * Returns { ok: true, latencyMs, source, url } or { ok: false, error }.
 */

import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionFromRequest } from "@/lib/auth";
import { resolveExternalGateway } from "@/lib/gateway-external";
import { probeGatewayHandshake } from "@/lib/gateway-handshake";

export async function POST(req: Request) {
  const user = getSessionFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const external = resolveExternalGateway(getDb(), user.id);
  const target =
    external ?? {
      url: process.env.GATEWAY_URL ?? "ws://127.0.0.1:18789/",
      token: process.env.GATEWAY_TOKEN ?? "",
    };
  const source = external ? "external" : "local";

  const result = await probeGatewayHandshake(target.url, target.token ?? "");
  return NextResponse.json({ ...result, source, url: target.url });
}
