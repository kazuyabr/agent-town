/**
 * Diagnostic: which connect params does the local OpenClaw gateway accept?
 * gateway-client + backend is the documented trusted-loopback exception.
 */
import { WebSocket } from "ws";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const cfg = JSON.parse(fs.readFileSync(path.join(os.homedir(), ".openclaw", "openclaw.json"), "utf8"));
const token = cfg.gateway?.auth?.token;
console.log("token present:", Boolean(token), "len:", token?.length ?? 0);

function tryConnect(label, client, extra = {}, includeDeviceStub = false) {
  return new Promise((resolve) => {
    const ws = new WebSocket("ws://127.0.0.1:18789/");
    const timer = setTimeout(() => {
      try { ws.close(); } catch {}
      resolve({ label, result: "timeout" });
    }, 12000);

    let connectId = null;
    ws.on("message", (raw) => {
      let frame;
      try { frame = JSON.parse(String(raw)); } catch { return; }

      if (frame.type === "event" && frame.event === "connect.challenge") {
        const payload = frame.payload ?? {};
        connectId = "probe-" + Date.now();
        const params = {
          minProtocol: 4,
          maxProtocol: 4,
          client,
          role: "operator",
          scopes: ["operator.read", "operator.write"],
          auth: { token },
          locale: "en-US",
          ...extra,
        };
        if (includeDeviceStub && payload.ts != null) {
          params.device = {
            id: "agent-town-device",
            publicKey: "",
            signature: "",
            signedAt: payload.ts,
            nonce: payload.nonce ?? "",
          };
        }
        ws.send(JSON.stringify({ type: "req", id: connectId, method: "connect", params }));
        return;
      }

      if (frame.type === "res" && frame.id === connectId) {
        clearTimeout(timer);
        try { ws.close(); } catch {}
        resolve({
          label,
          result: frame.ok ? "HELLO-OK" : "REJECTED",
          error: frame.error?.message,
          code: frame.error?.code,
          scopes: frame.payload?.auth?.scopes,
        });
      }
    });
    ws.on("error", (err) => { clearTimeout(timer); resolve({ label, result: "ws-error", error: err.message }); });
    ws.on("close", () => { clearTimeout(timer); if (connectId === null) resolve({ label, result: "closed-before-connect" }); });
  });
}

const results = [];

// A. Trusted backend, no device (the documented exception)
results.push(await tryConnect(
  "backend-no-device",
  { id: "gateway-client", displayName: "Agent Town", version: "1.0.0", platform: "web", mode: "backend", instanceId: "aw-probe" },
));

// B. client.id=cli + mode=cli, no device
results.push(await tryConnect(
  "cli-no-device",
  { id: "cli", version: "1.0.0", platform: "web", mode: "cli" },
));

// C. webchat-ui + webchat (the browser companion), no device
results.push(await tryConnect(
  "webchatui-no-device",
  { id: "webchat-ui", version: "1.0.0", platform: "web", mode: "webchat" },
));

// D. gateway-client backend WITH a device stub (see if it wants a real key)
results.push(await tryConnect(
  "backend-with-device-stub",
  { id: "gateway-client", displayName: "Agent Town", version: "1.0.0", platform: "web", mode: "backend", instanceId: "aw-probe" },
  {},
  true,
));

for (const r of results) {
  console.log(r.label + ":", JSON.stringify({ result: r.result, error: r.error, code: r.code, scopes: r.scopes }));
}
