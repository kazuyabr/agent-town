"use client";

import { useState, useEffect, useCallback } from "react";
import { useStudio } from "@/lib/store";
import { LS_CONFIG, STATUS_LABELS } from "@/lib/constants";
import { parseGatewayAddress, getAgentProvider, getDefaultGatewayUrl, normalizeLocalGatewayUrl } from "@/lib/utils";
import HudFlyout from "./HudFlyout";

const DEFAULT_GATEWAY = getDefaultGatewayUrl();
const DEFAULT_TOKEN = process.env.NEXT_PUBLIC_GATEWAY_TOKEN ?? "";
const IS_AUGGIE = getAgentProvider() === "auggie";

function loadSavedConfig(): { url: string; token: string } {
  try {
    const raw = typeof window !== "undefined" ? localStorage.getItem(LS_CONFIG) : null;
    if (raw) {
      const parsed = JSON.parse(raw) as { url?: string; token?: string };
      return {
        url: normalizeLocalGatewayUrl(parsed.url || DEFAULT_GATEWAY),
        token: parsed.token || DEFAULT_TOKEN,
      };
    }
  } catch {}
  return { url: DEFAULT_GATEWAY, token: DEFAULT_TOKEN };
}

function getConnectionMode(): "local" | "external" | "none" {
  try {
    const raw = localStorage.getItem(LS_CONFIG);
    if (raw) {
      const parsed = JSON.parse(raw) as { url?: string; token?: string };
      if (parsed.url && parsed.url.startsWith("ws")) return "local";
      if (parsed.url && parsed.url.startsWith("wss")) return "local";
    }
  } catch {}
  return "none";
}

export default function ConnectionPanel() {
  const { state, connect, disconnect, getExternalGatewayConfig, setExternalGatewayConfig, removeExternalGatewayConfig } = useStudio();
  const [url, setUrl] = useState(() => loadSavedConfig().url);
  const [token, setToken] = useState(() => loadSavedConfig().token);
  const isConnected = state.connection === "connected";
  const isConnecting = state.connection === "connecting";
  const isAuthFailed = state.connection === "auth_failed";
  const isUnreachable = state.connection === "unreachable";
  const isRateLimited = state.connection === "rate_limited";

  const [error, setError] = useState("");
  const [testing, setTesting] = useState(false);
  const [externalConfig, setExternalConfig] = useState<{ url: string; hasToken: boolean } | null>(null);
  const [mode, setMode] = useState<"local" | "external" | "none">("none");

  // Fetch external config on mount
  useEffect(() => {
    const fetchExternal = async () => {
      try {
        const res = await fetch("/api/gateway-config");
        if (res.ok) {
          const data = await res.json();
          if (data.config) {
            setExternalConfig(data.config);
            setMode("external");
          } else {
            setMode("local");
          }
        }
      } catch {}
    };
    fetchExternal();
  }, []);

  // Auto-connect on mount based on mode
  useEffect(() => {
    if (isConnected || isConnecting) return;
    if (IS_AUGGIE) return;

    const autoConnect = async () => {
      if (mode === "external" && externalConfig?.url) {
        // Try external config first
        setError("");
        try {
          const res = await fetch("/api/gateway-test", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url: externalConfig.url, token: "" }),
          });
          const data = await res.json();
          if (data.ok) {
            connect({ url: externalConfig.url, token: "" });
            return;
          }
        } catch {}
      }

      // Fallback to local auto-connect
      try {
        const res = await fetch("/api/gateway-test", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: DEFAULT_GATEWAY, token: "" }),
        });
        const data = await res.json();
        if (data.ok) {
          connect({ url: DEFAULT_GATEWAY, token: "" });
          return;
        }
      } catch {}
    };
    autoConnect();
  }, [mode, externalConfig, isConnected, isConnecting]);

  const handleConnect = useCallback(async () => {
    setError("");
    if (IS_AUGGIE) {
      connect({ url: "", token: "" });
      return;
    }
    const parsed = parseGatewayAddress(url);
    if (!parsed) {
      setError("Invalid URL. Use ws://host:port or host:port.");
      return;
    }
    // Save to localStorage for manual fallback
    localStorage.setItem(LS_CONFIG, JSON.stringify({ url: parsed, token: token.trim() }));
    // Also save as external config if using wss or explicit external
    if (url.startsWith("wss://") || url.startsWith("ws://")) {
      await fetch("/api/gateway-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: parsed, token: token.trim() }),
      });
    }
    connect({ url: parsed, token: token.trim() });
  }, [url, token]);

  const handleTestConnection = useCallback(async () => {
    setTesting(true);
    setError("");
    try {
      // Phase B: API now resolves the config for the authenticated user.
      // We send no body to test the currently saved external config.
      const res = await fetch("/api/gateway-test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (data.ok) {
        setError(`Connected in ${data.latencyMs}ms`);
      } else {
        setError(data.error || "Connection failed");
      }
    } catch (err) {
      setError(String(err));
    } finally {
      setTesting(false);
    }
  }, []);

  const handleSwitchMode = useCallback((newMode: "local" | "external") => {
    setMode(newMode);
    if (newMode === "local") {
      setUrl(DEFAULT_GATEWAY);
      setToken("");
    }
  }, []);

  const handleDisconnect = useCallback(() => {
    disconnect();
    // Don't clear mode — user can reconnect with same mode
  }, []);

  const handleRemoveExternal = useCallback(async () => {
    await fetch("/api/gateway-config", { method: "DELETE" });
    setExternalConfig(null);
    setMode("local");
    setUrl(DEFAULT_GATEWAY);
    setToken("");
  }, []);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    event.stopPropagation();
    if (event.key === "Enter") {
      event.preventDefault();
      handleConnect();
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
        {/* Mode selector */}
        <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
          <button
            type="button"
            className={`pixel-button ${mode === "local" ? "pixel-button--primary" : ""}`}
            onClick={() => handleSwitchMode("local")}
            disabled={mode === "local"}
            style={{ fontSize: 7, padding: "3px 8px" }}
          >
            Local
          </button>
          <button
            type="button"
            className={`pixel-button ${mode === "external" ? "pixel-button--primary" : ""}`}
            onClick={() => handleSwitchMode("external")}
            disabled={mode === "external"}
            style={{ fontSize: 7, padding: "3px 8px" }}
          >
            External
          </button>
        </div>

        {mode === "external" && externalConfig && (
          <div style={{ marginBottom: 8, fontSize: 7, color: "var(--pixel-accent)" }}>
            Using: {externalConfig.url} {externalConfig.hasToken && "•••"}
          </div>
        )}

        {!isConnected && !isConnecting && (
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
              placeholder="ws://127.0.0.1:18789"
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
              placeholder="optional"
            />
          </>
        )}

        {isAuthFailed && !error && (
          <p style={{ color: "var(--pixel-red)", fontSize: "8px" }}>
            Authentication failed. Token may be invalid or expired — please re-enter.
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

        {!isConnected && !isConnecting ? (
          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <button
              type="button"
              className="pixel-button pixel-button--primary"
              onClick={handleConnect}
              disabled={!url.trim()}
            >
              Connect
            </button>
            <button
              type="button"
              className="pixel-button"
              onClick={handleTestConnection}
              disabled={testing || !url.trim()}
            >
              {testing ? "Testing..." : "Test Connection"}
            </button>
            {mode === "external" && externalConfig && (
              <button
                type="button"
                className="pixel-button"
                onClick={handleRemoveExternal}
                style={{ color: "var(--pixel-red)" }}
              >
                Remove External
              </button>
            )}
          </div>
        ) : null}

        {isConnected ? (
          <button type="button" className="pixel-button" onClick={handleDisconnect}>
            Disconnect
          </button>
        ) : null}

        {isConnecting ? (
          <button type="button" className="pixel-button" onClick={disconnect}>
            Cancel
          </button>
        ) : null}
      </div>
    </HudFlyout>
  );
}
