"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useStudio } from "@/lib/store";
import { useCity } from "@/lib/CityProvider";
import { gameEvents } from "@/lib/events";
import type {
  SeatState,
  AgentInspectorInfo,
  AgentSessionInfo,
} from "@/types/game";
import HudFlyout from "./HudFlyout";
import CharacterPortrait from "./CharacterPortrait";
import MarkdownContent from "./MarkdownContent";

interface AgentInspectorPanelProps {
  inModal?: boolean;
  onExpand?: () => void;
}

export default function AgentInspectorPanel({ inModal, onExpand }: AgentInspectorPanelProps) {
  const { state, switchSession } = useStudio();
  const { slug } = useCity();
  const [inspectedSeatId, setInspectedSeatId] = useState<string | null>(null);
  const [agentInfo, setAgentInfo] = useState<AgentInspectorInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedSection, setExpandedSection] = useState<string | null>(null);
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [changingModel, setChangingModel] = useState(false);

  const assignedSeats = useMemo(
    () => state.seats.filter((s) => s.assigned),
    [state.seats],
  );

  const selectedSeat = useMemo(
    () => assignedSeats.find((s) => s.seatId === inspectedSeatId) ?? assignedSeats[0],
    [assignedSeats, inspectedSeatId],
  );

  const isAgentSeat = (selectedSeat?.seatType === "agent" || selectedSeat?.label === "Alice") && !!(selectedSeat?.agentConfig?.agentId || selectedSeat?.label === "Alice");

  const fetchAgentInfo = useCallback(async (agentId: string) => {
    setLoading(true);
    setError(null);
    try {
      // Se for o agente principal ("main" ou "Alice"), buscamos contexto do estado interno e não chamamos a API
      if (agentId === "main" || agentId === "Alice") {
        const liveSessions: AgentSessionInfo[] = state.sessions
          .filter((s) => s.key.startsWith(`agent:main:`))
          .map((s) => ({
            key: s.key,
            label: s.label,
            model: state.sessionMetrics.model,
            tokens: state.sessionMetrics.usedTokens,
            contextTokens: state.sessionMetrics.maxContextTokens,
            updatedAt: s.createdAt,
          }));
        setAgentInfo({
          agentId: "main",
          connected: state.connection === "connected",
          sessions: liveSessions,
        });
        return;
      }

      const res = await fetch(`/api/agents/discover?town=${encodeURIComponent(slug)}`);
      if (!res.ok) throw new Error("Failed to fetch agent info");
      const data = await res.json();
      const agent = (data.agents as AgentInspectorInfo[]).find((a) => a.agentId === agentId);
      if (agent) {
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
        setAgentInfo({ agentId, connected: state.connection === "connected", sessions: [] });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  }, [state.sessions, state.sessionMetrics, state.connection]);

  const handleModelChange = useCallback(async (newModel: string) => {
    if (!newModel || !selectedSeat?.agentConfig?.agentId) return;
    const agentId = selectedSeat.agentConfig.agentId;
    setChangingModel(true);
    try {
      const res = await fetch("/api/agents/update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agentId, model: newModel, town: slug }),
      });
      if (!res.ok) throw new Error("Failed to update model");
      // Refresh agent info to show new model
      fetchAgentInfo(agentId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to change model");
    } finally {
      setChangingModel(false);
    }
  }, [selectedSeat?.agentConfig?.agentId, fetchAgentInfo]);

  // Fetch available models on mount
  useEffect(() => {
    fetch("/api/models")
      .then((res) => res.json())
      .then((data) => setAvailableModels(data.models || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const agentId = selectedSeat?.agentConfig?.agentId || (selectedSeat?.label === "Alice" ? "Alice" : null);
    if (isAgentSeat && agentId) {
      fetchAgentInfo(agentId);
    } else {
      setAgentInfo(null);
      setError(null);
    }
  }, [isAgentSeat, selectedSeat?.agentConfig?.agentId, selectedSeat?.label, fetchAgentInfo]);

  const handleSeatSelect = (seat: SeatState) => {
    setInspectedSeatId(seat.seatId);
  };

  // Clique num card de agente (TopBar) abre o inspetor já no assento certo.
  useEffect(() => {
    const unsub = gameEvents.on("inspect-seat", (seatId) => {
      setInspectedSeatId(seatId);
    });
    return unsub;
  }, []);

  const handleOpenSession = (sessionKey: string) => {
    switchSession(sessionKey);
  };

  const toggleSection = (section: string) => {
    setExpandedSection((prev) => (prev === section ? null : section));
  };

  if (assignedSeats.length === 0) {
    return (
      <HudFlyout title="Inspector" subtitle="No seats assigned">
        <div className="hud-empty">
          Assign crew members to seats in the Team Manager to inspect them here.
        </div>
      </HudFlyout>
    );
  }

  const content = (
    <div className="hud-inspector">
      {/* Seat selector */}
      <div className="hud-inspector__seat-selector">
        {assignedSeats.map((seat) => (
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
        <div className="hud-empty">Loading...</div>
      ) : error ? (
        <div className="hud-empty" style={{ color: "var(--pixel-red)" }}>{error}</div>
      ) : (
        <div className="hud-inspector__content">
          {/* Header */}
          <div className="hud-inspector__header">
            <div className="hud-inspector__identity">
              {selectedSeat?.spritePath ? (
                <div className="hud-inspector__avatar-lg">
                  <CharacterPortrait spritePath={selectedSeat.spritePath} name={selectedSeat.label} large />
                </div>
              ) : (
                <span className="hud-inspector__emoji">{selectedSeat?.seatType === "agent" ? "◆" : "●"}</span>
              )}
              <div>
                <div className="hud-inspector__name">
                  {selectedSeat?.label ?? "Unknown"}
                  {(() => {
                    const prov =
                      selectedSeat?.provenance === "openclaw" ? "openclaw"
                      : selectedSeat?.provenance === "frontend" ? "frontend"
                      : selectedSeat?.provenance;
                    if (!prov) return null;
                    const color = prov === "openclaw" ? "var(--pixel-accent)" : "var(--pixel-muted)";
                    return (
                      <span
                        style={{
                          fontSize: 8,
                          padding: "2px 5px",
                          border: "1px solid var(--pixel-line)",
                          color,
                          verticalAlign: "middle",
                          marginLeft: 6,
                        }}
                        title={prov === "openclaw" ? "Agente criado no OpenClaw" : "Criado no Agent Town"}
                      >
                        {prov === "openclaw" ? "OpenClaw" : prov === "frontend" ? "Frontend" : prov}
                      </span>
                    );
                  })()}
                </div>
                <div className="hud-inspector__meta">
                  {selectedSeat?.roleTitle ?? (selectedSeat?.seatType === "agent" ? "Agent" : "Worker")}
                  {isAgentSeat && agentInfo?.model ? ` · ${agentInfo.model}` : ""}
                </div>
                {/* Declaração de representação: quem este assento representa no OpenClaw */}
                {isAgentSeat && (agentInfo?.agentId || agentInfo?.identity?.name) && (
                  <div style={{ fontSize: 8, color: "var(--pixel-muted)", marginTop: 4 }}>
                    representa no OpenClaw:{" "}
                    <a
                      href={`http://127.0.0.1:18789/chat/${encodeURIComponent(agentInfo!.agentId ?? "")}`}
                      target="_blank"
                      rel="noreferrer"
                      style={{ color: "var(--pixel-accent)", textDecoration: "underline", fontWeight: 700 }}
                      title="Tratamento direto no OpenClaw pelo nome real"
                    >
                      {agentInfo!.identity?.name ?? agentInfo!.agentId}
                    </a>
                    {agentInfo!.agentId ? <span style={{ color: "var(--pixel-muted)" }}> ({agentInfo!.agentId})</span> : null}
                  </div>
                )}
                {isAgentSeat && agentInfo && (
                  <div className="hud-inspector__model-select" style={{ marginTop: 4 }}>
                    <select
                      className="pixel-input"
                      style={{ fontSize: "8px", padding: "2px 6px", height: "20px", width: "100%" }}
                      value={agentInfo.model || ""}
                      onChange={(e) => handleModelChange(e.target.value)}
                      disabled={changingModel || availableModels.length === 0}
                    >
                      {availableModels.map((m) => (
                        <option key={m} value={m} selected={m === agentInfo.model}>
                          {m}
                        </option>
                      ))}
                    </select>
                    {changingModel && (
                      <span style={{ fontSize: "7px", color: "var(--pixel-accent)" }}>Saving...</span>
                    )}
                  </div>
                )}
              </div>
            </div>
            <div className={`hud-inspector__connection ${state.connection === "connected" ? "hud-inspector__connection--online" : "hud-inspector__connection--offline"}`}>
              {state.connection === "connected" ? "Online" : "Offline"}
            </div>
          </div>

          {/* Quick stats */}
          <div className="hud-inspector__stats">
            <div className="hud-inspector__stat">
              <span className="hud-inspector__stat-label">Status</span>
              <span className={`hud-inspector__stat-value hud-status hud-status--${selectedSeat?.status ?? "empty"}`}>
                {selectedSeat?.status === "empty" ? "idle" : (selectedSeat?.status ?? "idle")}
              </span>
            </div>
            <div className="hud-inspector__stat">
              <span className="hud-inspector__stat-label">Type</span>
              <span className="hud-inspector__stat-value">
                {selectedSeat?.seatType === "agent" ? "Agent" : "Worker"}
              </span>
            </div>
            {isAgentSeat && agentInfo && (
              <div className="hud-inspector__stat">
                <span className="hud-inspector__stat-label">Sessions</span>
                <span className="hud-inspector__stat-value">{agentInfo.sessions?.length ?? 0}</span>
              </div>
            )}
          </div>

          {/* Current task */}
          {selectedSeat?.taskSnippet && (
            <div className="hud-inspector__current-task">
              <span className="hud-inspector__current-task-label">Task:</span>
              <span className="hud-inspector__current-task-text">{selectedSeat.taskSnippet}</span>
            </div>
          )}

          {/* Agent-only sections */}
          {isAgentSeat && agentInfo && (
            <>
              {/* Sessions */}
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

              {/* Workspace */}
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

              {/* Soul */}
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

              {/* Identity */}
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
            </>
          )}

          {/* Worker-only: show session info */}
          {!isAgentSeat && selectedSeat && (
            <div className="hud-inspector__section">
              <button
                type="button"
                className="hud-inspector__section-header"
                onClick={() => toggleSection("worker-info")}
              >
                <span>Worker Info</span>
                <span className="hud-inspector__section-chevron">
                  {expandedSection === "worker-info" ? "▼" : "▶"}
                </span>
              </button>
              {expandedSection === "worker-info" && (
                <div className="hud-inspector__section-body">
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 9 }}>
                    <div><strong>Seat ID:</strong> {selectedSeat.seatId}</div>
                    <div><strong>Role:</strong> {selectedSeat.roleTitle ?? "Worker"}</div>
                    <div><strong>Status:</strong> {selectedSeat.status === "empty" ? "idle" : selectedSeat.status}</div>
                    {selectedSeat.runId && <div><strong>Run ID:</strong> {selectedSeat.runId}</div>}
                    {selectedSeat.startedAt && (
                      <div><strong>Started:</strong> {new Date(selectedSeat.startedAt).toLocaleTimeString()}</div>
                    )}
                  </div>
                </div>
              )}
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
      title="Inspector"
      subtitle={assignedSeats.length > 0 ? `${assignedSeats.length} seat${assignedSeats.length > 1 ? "s" : ""} assigned` : "No seats"}
      onExpand={onExpand}
    >
      {content}
    </HudFlyout>
  );
}