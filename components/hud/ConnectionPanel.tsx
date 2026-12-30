"use client";

import { useState, useEffect, useCallback } from "react";
import { useStudio } from "@/lib/store";
import { LS_CONFIG, STATUS_LABELS } from "@/lib/constants";
import { parseGatewayAddress, getAgentProvider, getDefaultGatewayUrl } from "@/lib/utils";
import HudFlyout from "./HudFlyout";

const DEFAULT_GATEWAY = getDefaultGatewayUrl();
const IS_AUGGIE = getAgentProvider() === "auggie";

interface GatewayConfigResponse {
  ok?: boolean;
  url?: string;
  hasToken?: boolean;
  error?: string;
}

async function clearExternalConfig(): Promise<void> {
  const res = await fetch("/api/gateway-config", { method: "DELETE" });
  if (!res.ok) {
    const data = (await res.json()) as { error?: string };
    throw new Error(data.error || "Could not switch to the local gateway");
  }
}

async function saveExternalConfig(url: string, token: string) {
  const res = await fetch("/api/gateway-config", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url, token: token.trim() || undefined }),
  });
  const data = (await res.json()) as GatewayConfigResponse;
  if (!res.ok || !data.ok || !data.url) {
    throw new Error(data.error || "Could not save external gateway configuration");
  }
  return { url: data.url, hasToken: Boolean(data.hasToken) };
}

export default function ConnectionPanel() {
  const { state, connect, disconnect } = useStudio();
  const [url, setUrl] = useState(DEFAULT_GATEWAY);
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [testing, setTesting] = useState(false);
  const [externalConfig, setExternalConfig] = useState<{ url: string; hasToken: boolean } | null>(
    null,
  );
  const [mode, setMode] = useState<"local" | "external" | "none">("none");
  const [configLoaded, setConfigLoaded] = useState(false);

  const isConnected = state.connection === "connected";
  const isConnecting = state.connection === "connecting";
  const isAuthFailed = state.connection === "auth_failed";
  const isIdentityRequired = state.connection === "identity_required";
  const isUnreachable = state.connection === "unreachable";
  const isRateLimited = state.connection === "rate_limited";

  useEffect(() => {
    let active = true;
    const fetchExternal = async () => {
      try {
        const res = await fetch("/api/gateway-config");
        if (!res.ok) throw new Error("Could not load gateway configuration");
        const data = (await res.json()) as {
          config?: { url?: string; hasToken?: boolean } | null;
        };
        if (!active) return;
        if (data.config?.url) {
          setExternalConfig({
            url: data.config.url,
            hasToken: Boolean(data.config.hasToken),
          });
          setMode("external");
          setUrl(data.config.url);
        } else {
          setMode("local");
          setUrl(DEFAULT_GATEWAY);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : String(err));
          setMode("none");
        }
      } finally {
        if (active) setConfigLoaded(true);
      }
    };
    void fetchExternal();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (
      !configLoaded ||
      mode === "none" ||
      (mode === "external" && !externalConfig) ||
      isConnected ||
      isConnecting ||
      IS_AUGGIE
    ) {
      return;
    }

    let active = true;
    const autoConnect = async () => {
      try {
        const res = await fetch("/api/gateway-test", { method: "POST" });
        const data = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok || !data.ok) {
          if (active) setError(data.error || "Gateway connection test failed");
          return;
        }
        if (active) connect({ url: DEFAULT_GATEWAY, token: "" });
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : String(err));
      }
    };
    void autoConnect();
    return () => {
      active = false;
    };
  }, [configLoaded, mode, externalConfig, isConnected, isConnecting, connect]);

  const handleConnect = useCallback(async () => {
    setError("");
    if (IS_AUGGIE) {
      connect({ url: "", token: "" });
      return;
    }

    try {
      if (mode === "external") {
        if (!url.trim()) throw new Error("Enter the external gateway URL.");
        const parsed = parseGatewayAddress(url);
        if (!parsed) throw new Error("Invalid URL. Use ws://host:port or host:port.");
        setExternalConfig(await saveExternalConfig(parsed, token));
      } else {
        await clearExternalConfig();
        setExternalConfig(null);
      }

      localStorage.setItem(LS_CONFIG, JSON.stringify({ url: DEFAULT_GATEWAY, token: "" }));
      connect({ url: DEFAULT_GATEWAY, token: "" });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [url, token, mode, connect]);

  const handleTestConnection = useCallback(async () => {
    setTesting(true);
    setError("");
    try {
      if (mode === "external") {
        if (!url.trim()) throw new Error("Enter the external gateway URL.");
        const parsed = parseGatewayAddress(url);
        if (!parsed) throw new Error("Invalid URL. Use ws://host:port or host:port.");
        setExternalConfig(await saveExternalConfig(parsed, token));
      } else {
        await clearExternalConfig();
        setExternalConfig(null);
      }

      const res = await fetch("/api/gateway-test", { method: "POST" });
      const data = (await res.json()) as {
        ok?: boolean;
        latencyMs?: number;
        source?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Connection test failed");
      if (data.ok) {
        setError(`Connected to ${data.source} in ${data.latencyMs}ms`);
      } else {
        setError(data.error || "Connection failed");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setTesting(false);
    }
  }, [mode, url, token]);

  const handleSwitchMode = useCallback(
    async (newMode: "local" | "external") => {
      setError("");
      disconnect();
      setMode(newMode);
      setToken("");
      if (newMode === "local") {
        setUrl(DEFAULT_GATEWAY);
        try {
          await clearExternalConfig();
          setExternalConfig(null);
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err));
        }
      } else {
        setUrl(externalConfig?.url ?? "");
      }
    },
    [disconnect, externalConfig],
  );

  const handleDisconnect = useCallback(() => {
    disconnect();
  }, [disconnect]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    event.stopPropagation();
    if (event.key === "Enter") {
      event.preventDefault();
      void handleConnect();
    }
  };

  if (IS_AUGGIE) {
    return (
      <HudFlyout title="Connection" subtitle="Auggie CLI">
        <p style={{ color: "var(--pixel-muted)", fontSize: "8px" }}>
          Using Auggie CLI as agent provider.
        </p>
      </HudFlyout>
    );
  }

  return (
    <HudFlyout title="Connection" subtitle={STATUS_LABELS[state.connection]}>
      <div className="hud-panel__stack">
        <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
          <button
            type="button"
            className={`pixel-button ${mode === "local" ? "pixel-button--primary" : ""}`}
            onClick={() => void handleSwitchMode("local")}
            disabled={mode === "local"}
            style={{ fontSize: 7, padding: "3px 8px" }}
          >
            Local
          </button>
          <button
            type="button"
            className={`pixel-button ${mode === "external" ? "pixel-button--primary" : ""}`}
            onClick={() => void handleSwitchMode("external")}
            disabled={mode === "external"}
            style={{ fontSize: 7, padding: "3px 8px" }}
          >
            External
          </button>
        </div>

        {mode === "local" && !isConnected && !isConnecting && (
          <p style={{ color: "var(--pixel-muted)", fontSize: 8, margin: 0 }}>
            Uses the server&apos;s local OpenClaw gateway through the authenticated proxy. The
            gateway token stays on the server.
          </p>
        )}

        {mode === "external" && externalConfig && (
          <div style={{ marginBottom: 8, fontSize: 7, color: "var(--pixel-accent)" }}>
            Saved: {externalConfig.url} {externalConfig.hasToken && "•••"}
          </div>
        )}

        {mode === "external" && !isConnected && !isConnecting && (
          <>
            <label className="hud-panel__label">Gateway URL</label>
            <input
              className="pixel-input hud-panel__input"
              value={url}
              onChange={(event) => {
                setUrl(event.target.value);
                setError("");
              }}
              onKeyDown={handleKeyDown}
              placeholder="wss://gateway.example.com"
            />
            <label className="hud-panel__label">Token</label>
            <input
              className="pixel-input hud-panel__input"
              type="password"
              value={token}
              onChange={(event) => {
                setToken(event.target.value);
                setError("");
              }}
              onKeyDown={handleKeyDown}
              placeholder={externalConfig?.hasToken ? "Leave blank to keep saved token" : "optional"}
            />
          </>
        )}

        {isAuthFailed && !error && (
          <p style={{ color: "var(--pixel-red)", fontSize: "8px" }}>
            Authentication failed. Check the gateway response and saved credentials.
          </p>
        )}
        {isIdentityRequired && !error && (
          <p style={{ color: "var(--pixel-red)", fontSize: "8px" }}>
            This gateway requires a paired device identity. That is separate from token validation;
            Agent Town does not yet support remote device pairing.
          </p>
        )}
        {isUnreachable && !error && (
          <p style={{ color: "var(--pixel-red)", fontSize: "8px" }}>
            Gateway is unreachable. Please check if your gateway is running.
          </p>
        )}
        {isRateLimited && !error && (
          <p style={{ color: "var(--pixel-red)", fontSize: "8px" }}>
            Too many failed attempts. Please wait a moment before retrying.
          </p>
        )}
        {error && <p style={{ color: "var(--pixel-red)", fontSize: "8px" }}>{error}</p>}

        {!isConnected && !isConnecting && (
          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <button
              type="button"
              className="pixel-button pixel-button--primary"
              onClick={() => void handleConnect()}
              disabled={mode === "none" || (mode === "external" && !url.trim())}
            >
              Connect
            </button>
            <button
              type="button"
              className="pixel-button"
              onClick={() => void handleTestConnection()}
              disabled={
                testing ||
                mode === "none" ||
                (mode === "external" && !url.trim())
              }
            >
              {testing ? "Testing..." : "Test Connection"}
            </button>
          </div>
        )}

        {isConnected && (
          <button type="button" className="pixel-button" onClick={handleDisconnect}>
            Disconnect
          </button>
        )}

        {isConnecting && (
          <button type="button" className="pixel-button" onClick={disconnect}>
            Cancel
          </button>
        )}
      </div>
    </HudFlyout>
  );
}
