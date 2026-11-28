"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useStudio } from "@/lib/store";
import { formatRelativeTime } from "@/lib/constants";
import type { SeatState, AgentInspectorInfo, AgentSessionInfo, WorkspaceFileInfo } from "@/types/game";
import HudFlyout from "./HudFlyout";
import CharacterPortrait from "./CharacterPortrait";
import MarkdownContent from "./MarkdownContent";

interface AgentInspectorPanelProps {
  inModal?: boolean;
  onExpand?: () => void;
}

export default function AgentInspectorPanel({ inModal, onExpand }: AgentInspectorPanelProps) {
  const { state, switchSession } = useStudio();
  const [inspectedSeatId, setInspectedSeatId] = useState<string | null>(null);
  const [agentInfo, setAgentInfo] = useState<AgentInspectorInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedSection, setExpandedSection] = useState<string | null>(null);

  const agentSeats = useMemo(
    () => state.seats.filter((s) => s.assigned && s.seatType === "agent"),
    [state.seats],
  );

  const selectedSeat = useMemo(
    () => agentSeats.find((s) => s.seatId === inspectedSeatId) ?? agentSeats[0],
    [agentSeats, inspectedSeatId],
  );

  const fetchAgentInfo = useCallback(async (agentId: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/agents/discover");
      if (!res.ok) throw new Error("Failed to fetch agent info");
      const data = await res.json();
      const agent = (data.agents as AgentInspectorInfo[]).find((a) => a.agentId === agentId);
      if (agent) {
        // Enrich with live session data from store
        const liveSessions: AgentSessionInfo[] = state.sessions
          .filter((s) => s.key.startsWith(`agent:${agentId}:`))
          .map((s) => ({
            key: s.key,
            label: s.label,
            model: state.sessionMetrics.model,
            tokens: state.sessionMetrics.usedTokens,
            contextTokens: state.sessionMetrics.maxContextTokens,
            updatedAt: s.createdAt,
          }));
        setAgentInfo({ ...agent, sessions: liveSessions, connected: state.connection === "connected" });
      } else {
        setAgentInfo(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  }, [state.sessions, state.sessionMetrics, state.connection]);

  useEffect(() => {
    if (selectedSeat?.agentConfig?.agentId) {
      fetchAgentInfo(selectedSeat.agentConfig.agentId);
    }
  }, [selectedSeat?.agentConfig?.agentId, fetchAgentInfo]);

  const handleSeatSelect = (seat: SeatState) => {
    setInspectedSeatId(seat.seatId);
  };

  const handleOpenSession = (sessionKey: string) => {
    switchSession(sessionKey);
  };

  const toggleSection = (section: string) => {
    setExpandedSection((prev) => (prev === section ? null : section));
  };

  if (agentSeats.length === 0) {
    return (
      <HudFlyout title="Agent Inspector" subtitle="No agents assigned">
        <div className="hud-empty">
          Assign an OpenClaw agent to a seat in the Team Manager to inspect it here.
        </div>
      </HudFlyout>
    );
  }

  const content = (
    <div className="hud-inspector">
      {/* Seat selector */}
      <div className="hud-inspector__seat-selector">
        {agentSeats.map((seat) => (
          <button
            key={seat.seatId}
            type="button"
            className={`hud-inspector__seat-btn ${selectedSeat?.seatId === seat.seatId ? "hud-inspector__seat-btn--active" : ""}`}
            onClick={() => handleSeatSelect(seat)}
          >
            <div className="hud-inspector__seat-avatar">
              {seat.spritePath ? (
                <CharacterPortrait spritePath={seat.spritePath} name={seat.label} />
              ) : (
                <span className="hud-inspector__seat-placeholder">?</span>
              )}
            </div>
            <span className="hud-inspector__seat-name">{seat.label}</span>
            <span className={`pixel-dot pixel-dot--${seat.status === "running" ? "yellow" : seat.status === "failed" ? "red" : "green"}`} />
          </button>
        ))}
      </div>

      {loading ? (
        <div className="hud-empty">Loading agent info...</div>
      ) : error ? (
        <div className="hud-empty" style={{ color: "var(--pixel-red)" }}>{error}</div>
      ) : !agentInfo ? (
        <div className="hud-empty">No info available for this agent.</div>
      ) : (
        <div className="hud-inspector__content">
          {/* Header: identity */}
          <div className="hud-inspector__header">
            <div className="hud-inspector__identity">
              <span className="hud-inspector__emoji">{agentInfo.identity?.emoji ?? "◆"}</span>
              <div>
                <div className="hud-inspector__name">
                  {agentInfo.identity?.name ?? agentInfo.agentId}
                </div>
                <div className="hud-inspector__meta">
                  {selectedSeat?.roleTitle ?? "Agent"} · {agentInfo.model ?? "no model"}
                </div>
              </div>
            </div>
            <div className={`hud-inspector__connection ${agentInfo.connected ? "hud-inspector__connection--online" : "hud-inspector__connection--offline"}`}>
              {agentInfo.connected ? "Online" : "Offline"}
            </div>
          </div>

          {/* Quick stats */}
          <div className="hud-inspector__stats">
            <div className="hud-inspector__stat">
              <span className="hud-inspector__stat-label">Sessions</span>
              <span className="hud-inspector__stat-value">{agentInfo.sessions?.length ?? 0}</span>
            </div>
            <div className="hud-inspector__stat">
              <span className="hud-inspector__stat-label">Tokens</span>
              <span className="hud-inspector__stat-value">
                {agentInfo.sessions?.[0]?.tokens?.toLocaleString() ?? "--"}
              </span>
            </div>
            <div className="hud-inspector__stat">
              <span className="hud-inspector__stat-label">Status</span>
              <span className={`hud-inspector__stat-value hud-status hud-status--${selectedSeat?.status ?? "empty"}`}>
                {selectedSeat?.status ?? "idle"}
              </span>
            </div>
          </div>

          {/* Sessions section */}
          <div className="hud-inspector__section">
            <button
              type="button"
              className="hud-inspector__section-header"
              onClick={() => toggleSection("sessions")}
            >
              <span>Sessions ({agentInfo.sessions?.length ?? 0})</span>
              <span className="hud-inspector__section-chevron">
                {expandedSection === "sessions" ? "▼" : "▶"}
              </span>
            </button>
            {expandedSection === "sessions" && (
              <div className="hud-inspector__section-body">
                {agentInfo.sessions && agentInfo.sessions.length > 0 ? (
                  agentInfo.sessions.map((session) => (
                    <button
                      key={session.key}
                      type="button"
                      className="hud-inspector__session-item"
                      onClick={() => handleOpenSession(session.key)}
                      title={`Open session ${session.key}`}
                    >
                      <div className="hud-inspector__session-info">
                        <span className="hud-inspector__session-label">
                          {session.label ?? session.key.split(":").pop()}
                        </span>
                        <span className="hud-inspector__session-model">
                          {session.model ?? "unknown"}
                        </span>
                      </div>
                      <div className="hud-inspector__session-tokens">
                        {session.tokens?.toLocaleString() ?? 0} / {session.contextTokens?.toLocaleString() ?? "?"}
                      </div>
                    </button>
                  ))
                ) : (
                  <div className="hud-empty" style={{ padding: 12 }}>No active sessions</div>
                )}
              </div>
            )}
          </div>

          {/* Workspace section */}
          <div className="hud-inspector__section">
            <button
              type="button"
              className="hud-inspector__section-header"
              onClick={() => toggleSection("workspace")}
            >
              <span>Workspace</span>
              <span className="hud-inspector__section-chevron">
                {expandedSection === "workspace" ? "▼" : "▶"}
              </span>
            </button>
            {expandedSection === "workspace" && (
              <div className="hud-inspector__section-body">
                {agentInfo.workspace ? (
                  <>
                    <div className="hud-inspector__workspace-path">{agentInfo.workspace}</div>
                    {agentInfo.workspaceFiles && agentInfo.workspaceFiles.length > 0 ? (
                      <div className="hud-inspector__file-list">
                        {agentInfo.workspaceFiles.map((file) => (
                          <div key={file.path} className="hud-inspector__file-item">
                            <span className="hud-inspector__file-name">{file.name}</span>
                            <span className="hud-inspector__file-size">
                              {file.size < 1024 ? `${file.size} B` : `${(file.size / 1024).toFixed(1)} KB`}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="hud-empty" style={{ padding: 8 }}>No files</div>
                    )}
                  </>
                ) : (
                  <div className="hud-empty" style={{ padding: 8 }}>No workspace configured</div>
                )}
              </div>
            )}
          </div>

          {/* Soul section */}
          {agentInfo.soulFull && (
            <div className="hud-inspector__section">
              <button
                type="button"
                className="hud-inspector__section-header"
                onClick={() => toggleSection("soul")}
              >
                <span>SOUL.md</span>
                <span className="hud-inspector__section-chevron">
                  {expandedSection === "soul" ? "▼" : "▶"}
                </span>
              </button>
              {expandedSection === "soul" && (
                <div className="hud-inspector__section-body">
                  <div className="hud-inspector__markdown">
                    <MarkdownContent content={agentInfo.soulFull} />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Identity section */}
          {agentInfo.identityFull && (
            <div className="hud-inspector__section">
              <button
                type="button"
                className="hud-inspector__section-header"
                onClick={() => toggleSection("identity")}
              >
                <span>IDENTITY.md</span>
                <span className="hud-inspector__section-chevron">
                  {expandedSection === "identity" ? "▼" : "▶"}
                </span>
              </button>
              {expandedSection === "identity" && (
                <div className="hud-inspector__section-body">
                  <div className="hud-inspector__markdown">
                    <MarkdownContent content={agentInfo.identityFull} />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Current task */}
          {selectedSeat?.taskSnippet && (
            <div className="hud-inspector__current-task">
              <span className="hud-inspector__current-task-label">Current task:</span>
              <span className="hud-inspector__current-task-text">{selectedSeat.taskSnippet}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );

  if (inModal) {
    return content;
  }

  return (
    <HudFlyout
      title="Agent Inspector"
      subtitle={agentSeats.length > 0 ? `${agentSeats.length} agent${agentSeats.length > 1 ? "s" : ""} assigned` : "No agents"}
      onExpand={onExpand}
    >
      {content}
    </HudFlyout>
  );
}