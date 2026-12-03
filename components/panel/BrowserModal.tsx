"use client";

import { useState, useRef, useEffect } from "react";
import { useStudio } from "@/lib/store";

export default function BrowserModal() {
  const { state, setBrowserPanel } = useStudio();
  const { open, url } = state.browserPanel;
  // Default to DuckDuckGo which allows iframe embedding
  const [currentUrl, setCurrentUrl] = useState(url || "https://duckduckgo.com");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  // When external state changes (e.g., agent triggers browser), update currentUrl
  useEffect(() => {
    if (open && url) {
      setCurrentUrl(url);
      setError(null);
    }
  }, [open, url]);

  if (!open) return null;

  const navigate = (target: string) => {
    try {
      const parsed = new URL(target);
      const proxied = `/api/proxy?url=${encodeURIComponent(parsed.toString())}`;
      setCurrentUrl(proxied);
      setBrowserPanel(true, proxied);
      setIsLoading(true);
    } catch {
      // If not a full URL, try adding https://
      const proxied = `/api/proxy?url=${encodeURIComponent("https://" + target)}`;
      setCurrentUrl(proxied);
      setBrowserPanel(true, proxied);
      setIsLoading(true);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      navigate(e.currentTarget.value.trim());
    }
  };

  const handleIframeLoad = () => {
    setIsLoading(false);
    setError(null);
    // Try to read the real URL from iframe (cross-origin will fail, so we use our proxy URL)
    try {
      const iframe = iframeRef.current;
      if (iframe && iframe.contentWindow) {
        const realUrl = iframe.contentWindow.location.href;
        if (realUrl && realUrl.startsWith("/api/proxy?url=")) {
          setBrowserPanel(true, realUrl);
        }
      }
    } catch {
      // cross-origin blocked, use our tracked URL
    }
  };

  const handleIframeError = () => {
    setIsLoading(false);
    setError("Failed to load page. The site may block embedding.");
  };

  const handleClose = () => {
    setBrowserPanel(false, "");
    setCurrentUrl("https://duckduckgo.com");
    setIsLoading(false);
  };

  return (
    <div
      className="absolute inset-0 flex items-center justify-center"
      style={{ zIndex: 50, background: "rgba(0,0,0,0.6)", pointerEvents: "auto" }}
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div
        className="pixel-panel"
        style={{
          width: "90vw",
          height: "80vh",
          display: "flex",
          flexDirection: "column",
          padding: "10px",
        }}
      >
        {/* Header with address bar */}
        <div className="flex items-center gap-2" style={{ marginBottom: "8px" }}>
          <button
            className="pixel-button"
            style={{ fontSize: "8px", padding: "2px 6px" }}
            onClick={handleClose}
          >
            Close
          </button>
          <input
            type="text"
            className="pixel-input"
            style={{
              flex: 1,
              fontSize: "10px",
              padding: "4px 6px",
              height: "24px",
            }}
            value={currentUrl.replace("/api/proxy?url=", "").replace(/%2F/g, "/").replace(/%3A/g, ":").replace(/%3F/g, "?").replace(/%3D/g, "=").replace(/%26/g, "&")}
            onChange={(e) => setCurrentUrl("/api/proxy?url=" + encodeURIComponent(e.target.value))}
            onKeyDown={handleKeyDown}
            placeholder="Enter URL..."
            disabled={isLoading}
          />
          {isLoading && <span style={{ fontSize: "8px", color: "var(--pixel-accent)" }}>Loading...</span>}
        </div>

        {/* Iframe with proxy URL */}
        <div style={{ flex: 1, position: "relative", overflow: "hidden" }}>
          {isLoading && (
            <div style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "white",
              zIndex: 5,
            }}>
              <span style={{ fontSize: "10px", color: "var(--pixel-muted)" }}>Loading...</span>
            </div>
          )}
          {error && (
            <div style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "white",
              zIndex: 5,
              padding: 20,
            }}>
              <p style={{ fontSize: "10px", color: "var(--pixel-red)", textAlign: "center" }}>{error}</p>
            </div>
          )}
          <iframe
            ref={iframeRef}
            src={currentUrl}
            style={{ 
              flex: 1, 
              width: "100%", 
              height: "100%", 
              background: "white", 
              border: "none" 
            }}
            onLoad={handleIframeLoad}
            onError={handleIframeError}
            allow="clipboard-read; clipboard-write"
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
          />
        </div>
      </div>
    </div>
  );
}
