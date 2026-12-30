import { WebSocket } from "ws";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const cfg = JSON.parse(fs.readFileSync(path.join(os.homedir(), ".openclaw", "openclaw.json"), "utf8"));
const token = cfg.gateway?.auth?.token;

function tryConnect(label, scopes, client) {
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
        connectId = "probe-" + Date.now();
        ws.send(JSON.stringify({
          type: "req", id: connectId, method: "connect",
          params: {
            minProtocol: 4, maxProtocol: 4, client,
            role: "operator", scopes,
            auth: { token }, locale: "en-US",
          },
        }));
        return;
      }
      if (frame.type === "res" && frame.id === connectId) {
        clearTimeout(timer);
        try { ws.close(); } catch {}
        resolve({ label, result: frame.ok ? "HELLO-OK" : "REJECTED", error: frame.error?.message, code: frame.error?.code, grantedScopes: frame.payload?.auth?.scopes });
      }
    });
    ws.on("error", (err) => { clearTimeout(timer); resolve({ label, result: "ws-error", error: err.message }); });
  });
}

const backendClient = { id: "gateway-client", displayName: "Agent Town", version: "1.0.0", platform: "web", mode: "backend", instanceId: "aw-probe" };

for (const scopes of [
  ["operator.read", "operator.write"],
  ["operator.read", "operator.write", "operator.admin"],
]) {
  const r = await tryConnect("backend-" + scopes.join("+"), scopes, backendClient);
  console.log(r.label + ":", JSON.stringify(r));
}
