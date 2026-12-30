"use client";

import * as React from "react";
import { useState } from "react";
import CharacterPortrait from "@/components/hud/CharacterPortrait";
import { gameEvents } from "@/lib/events";

export interface RoomShellProps {
  id: string;
  name: string;
  type: string;
  capacity: number;
  capabilities: string | string[] | null;
  orchestratorAgentId?: string | null;
  videoCallEnabled?: boolean;
  onClick?: (room: RoomShellProps) => void;
  selected?: boolean;
}

const CAPABILITY_LABELS: Record<string, { icon: string; label: string }> = {
  browser: { icon: "🌐", label: "Navegador" },
  terminal: { icon: "⌨️", label: "Terminal" },
  desk: { icon: "🖥️", label: "Área de trabalho" },
  meeting: { icon: "🎥", label: "Reunião" },
  ceo: { icon: "👑", label: "CEO" },
  funcionario: { icon: "👔", label: "Funcionário" },
  subagent: { icon: "🤖", label: "Subagentes" },
  worker: { icon: "⚙️", label: "Worker" },
};

function parseCapabilities(raw?: string | string[] | null): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.filter((c): c is string => typeof c === "string" && c.length > 0);
  }
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((c): c is string => typeof c === "string" && c.length > 0);
    }
  } catch {
    /* ignore malformed */
  }
  return [];
}

export default function RoomShell(props: RoomShellProps) {
  const { id, name, type, capacity, capabilities: capabilitiesRaw, orchestratorAgentId, videoCallEnabled, selected, onClick } = props;
  const caps = parseCapabilities(capabilitiesRaw);
  const [isHovered, setIsHovered] = useState(false);

  return (
    <div
      className="room-shell"
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 8,
        width: Math.max(140, capacity * 34 + 40),
        padding: 12,
        background: "rgba(255,255,255,0.03)",
        border: `1px solid ${selected || isHovered ? "var(--pixel-accent)" : "var(--pixel-line)"}`,
        borderRadius: "var(--pixel-radius)",
        cursor: onClick ? "pointer" : "default",
      }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onClick={() => onClick?.(props)}
    >
      <div className="room-table" style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: 120, minWidth: 100 }}>
        <div style={{ fontSize: 28, marginBottom: 6 }}>{videoCallEnabled ? "🎥" : "🪑"}</div>
        <div style={{ fontSize: 10, color: "var(--pixel-muted)" }}>{capacity} lugares</div>
      </div>

      <div style={{ fontSize: 11, fontWeight: 700, color: "var(--pixel-text)", textAlign: "center", maxWidth: 110, overflow: "hidden", textOverflow: "ellipsis" }}>
        {name}
      </div>

      <div style={{ fontSize: 8, color: "var(--pixel-muted)", textAlign: "center" }}>{type}</div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 4, justifyContent: "center", marginTop: 4 }}>
        {caps.map((cap) => {
          const meta = CAPABILITY_LABELS[cap] || { icon: "❓", label: cap };
          return (
            <span
              key={cap}
              style={{
                fontSize: 8,
                color: "var(--pixel-accent)",
                background: "rgba(255,255,255,0.03)",
                padding: "2px 6px",
                borderRadius: 3,
                border: "1px solid var(--pixel-line)",
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
              }}
            >
              <span>{meta.icon}</span>
              <span>{meta.label}</span>
            </span>
          );
        })}
      </div>

      {orchestratorAgentId && (
        <div style={{ fontSize: 8, color: "var(--pixel-accent)", marginTop: 4, textAlign: "center" }}>
          Orquestrador: {orchestratorAgentId}
        </div>
      )}
    </div>
  );
}
