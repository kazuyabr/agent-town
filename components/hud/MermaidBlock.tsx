"use client";

import { useEffect, useId, useState } from "react";

export default function MermaidBlock({ chart }: { chart: string }) {
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rawId = useId();

  useEffect(() => {
    let cancelled = false;
    const renderId = `mermaid-${rawId.replace(/:/g, "")}-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 7)}`;

    async function render() {
      try {
        const mermaid = (await import("mermaid")).default;
        mermaid.initialize({
          startOnLoad: false,
          theme: "dark",
          securityLevel: "strict",
          fontFamily: "var(--pixel-font-chat), monospace",
          themeVariables: {
            darkMode: true,
            background: "#1a1814",
            primaryColor: "#252219",
            primaryTextColor: "#e8e2d8",
            primaryBorderColor: "#4a4238",
            lineColor: "#6b5f52",
            secondaryColor: "#322c24",
            tertiaryColor: "#252219",
            textColor: "#e8e2d8",
            mainBkg: "#252219",
            nodeBorder: "#4a4238",
            clusterBkg: "rgba(37,34,25,0.6)",
            clusterBorder: "#4a4238",
            titleColor: "#c9a227",
            edgeLabelBackground: "#1a1814",
          },
        });
        const { svg: rendered } = await mermaid.render(renderId, chart);
        if (!cancelled) setSvg(rendered);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      }
    }

    // Reset state on chart change
    setSvg(null);
    setError(null);
    render();
    return () => {
      cancelled = true;
    };
  }, [chart, rawId]);

  if (error) {
    return (
      <div className="hud-mermaid hud-mermaid--error">
        <div className="hud-mermaid__error-label">Mermaid error</div>
        <pre className="hud-mermaid__fallback">{chart}</pre>
        <div className="hud-mermaid__error-msg">{error}</div>
      </div>
    );
  }

  if (!svg) {
    return (
      <div className="hud-mermaid hud-mermaid--loading">
        <div className="hud-mermaid__loading">Rendering diagram...</div>
        <pre className="hud-mermaid__fallback hud-mermaid__fallback--dim">{chart}</pre>
      </div>
    );
  }

  return <div className="hud-mermaid" dangerouslySetInnerHTML={{ __html: svg }} />;
}
