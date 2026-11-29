"use client";

import { useMemo, useState } from "react";
import { useStudio } from "@/lib/store";
import { formatRelativeTime, isVisibleChatMessage } from "@/lib/constants";
import HudFlyout from "./HudFlyout";
import MarkdownContent from "./MarkdownContent";
import type { ChatMessage } from "@/types/game";

type PeriodFilter = "all" | "today" | "week" | "month";

const PERIOD_OPTIONS: { value: PeriodFilter; label: string }[] = [
  { value: "all", label: "All time" },
  { value: "today", label: "Today" },
  { value: "week", label: "Last 7 days" },
  { value: "month", label: "Last 30 days" },
];

function isWithinPeriod(iso: string, period: PeriodFilter): boolean {
  if (period === "all") return true;
  const ts = new Date(iso).getTime();
  const now = Date.now();
  const diff = now - ts;
  if (period === "today") return diff < 24 * 60 * 60 * 1000;
  if (period === "week") return diff < 7 * 24 * 60 * 60 * 1000;
  if (period === "month") return diff < 30 * 24 * 60 * 60 * 1000;
  return true;
}

export default function ConversationPanel({
  inModal,
  onExpand,
}: { inModal?: boolean; onExpand?: () => void } = {}) {
  const { state, markAllConversationsRead } = useStudio();
  const allMessages = state.chatMessages;
  const sessions = state.sessions;

  const [agentFilter, setAgentFilter] = useState<string>("all");
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>("all");
  const [sessionFilter, setSessionFilter] = useState<string>("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Only assistant + tool messages are \"agent conversations\". User messages go to CEO chat.
  const agentMessages = useMemo(
    () =>
      allMessages.filter(
        (m) => (m.role === "assistant" || m.role === "tool") && isVisibleChatMessage(m),
      ),
    [allMessages],
  );

  const agents = useMemo(() => {
    const s = new Set<string>();
    for (const m of agentMessages) {
      if (m.actorName) s.add(m.actorName);
      else if (m.role === "tool" && (m as ChatMessage & { toolName?: string }).toolName) {
        // tool messages without actorName still grouped under tool label
      }
    }
    // Also include task actorNames for completeness
    for (const t of state.tasks) if (t.actorName) s.add(t.actorName);
    return ["all", ...Array.from(s).sort()];
  }, [agentMessages, state.tasks]);

  const filtered = useMemo(() => {
    return agentMessages
      .filter((m) => {
        if (agentFilter !== "all" && (m.actorName ?? "") !== agentFilter) {
          // For tool messages without actorName, allow if filter is \"all\" only
          if (m.role === "tool") return false;
          return false;
        }
        if (sessionFilter !== "all" && m.sessionKey !== sessionFilter) return false;
        if (!isWithinPeriod(m.timestamp, periodFilter)) return false;
        return true;
      })
      .slice()
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 200);
  }, [agentMessages, agentFilter, sessionFilter, periodFilter]);

  const hasAny = agentMessages.length > 0;
  const hasFiltered = filtered.length > 0;

  const filters = (
    <div className="hud-conv-filters">
      <div className="hud-doc-filters__row">
        <label className="hud-doc-filters__field">
          <span>Agent</span>
          <select
            className="pixel-input hud-doc-filters__select"
            value={agentFilter}
            onChange={(e) => setAgentFilter(e.target.value)}
          >
            {agents.map((a) => (
              <option key={a} value={a}>
                {a === "all" ? "All agents" : a}
              </option>
            ))}
          </select>
        </label>
        <label className="hud-doc-filters__field">
          <span>Period</span>
          <select
            className="pixel-input hud-doc-filters__select"
            value={periodFilter}
            onChange={(e) => setPeriodFilter(e.target.value as PeriodFilter)}
          >
            {PERIOD_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="hud-doc-filters__row">
        <label className="hud-doc-filters__field hud-doc-filters__field--full">
          <span>Session</span>
          <select
            className="pixel-input hud-doc-filters__select"
            value={sessionFilter}
            onChange={(e) => setSessionFilter(e.target.value)}
          >
            <option value="all">All sessions</option>
            {sessions.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label ?? s.key.slice(0, 20)}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );

  const convList = (
    <div className="hud-conv-list">
      {!hasFiltered ? (
        <div className="hud-empty">
          {hasAny
            ? "No messages match filters."
            : "No conversations yet. Agent replies will appear here."}
        </div>
      ) : (
        filtered.map((msg) => {
          const expanded = inModal || expandedId === msg.id;
          const isTool = msg.role === "tool";
          const actor =
            msg.actorName ??
            (isTool ? ((msg as { toolName?: string }).toolName ?? "Tool") : "Agent");
          const preview = msg.content.slice(0, 100).replace(/\n/g, " ");
          return (
            <div key={msg.id} className={`hud-conv-item ${isTool ? "hud-conv-item--tool" : ""}`}>
              <button
                type="button"
                className="hud-conv-item__header"
                onClick={() => {
                  if (inModal) return;
                  setExpandedId(expanded ? null : msg.id);
                }}
              >
                <span className="hud-conv-item__agent">{actor}</span>
                <span className="hud-conv-item__time">{formatRelativeTime(msg.timestamp)}</span>
              </button>
              <button
                type="button"
                className="hud-conv-item__preview"
                onClick={() => {
                  if (inModal) return;
                  setExpandedId(expanded ? null : msg.id);
                }}
                title={msg.content}
              >
                {isTool ? `🔧 ${msg.content}` : preview}
                {msg.content.length > 100 && !expanded ? "…" : ""}
              </button>
              {expanded && (
                <div className="hud-conv-item__body">
                  {isTool ? (
                    <div className="hud-conv-item__tool">
                      <div className="hud-conv-item__tool-name">
                        {(msg as { toolName?: string }).toolName}
                      </div>
                      {(msg as { toolInput?: string }).toolInput && (
                        <pre className="hud-conv-item__tool-block">
                          {(msg as { toolInput?: string }).toolInput}
                        </pre>
                      )}
                      {(msg as { toolOutput?: string }).toolOutput && (
                        <pre className="hud-conv-item__tool-block hud-conv-item__tool-block--output">
                          {(msg as { toolOutput?: string }).toolOutput}
                        </pre>
                      )}
                      {!(
                        (msg as { toolInput?: string }).toolInput ||
                        (msg as { toolOutput?: string }).toolOutput
                      ) && <div className="hud-conv-item__tool-fallback">{msg.content}</div>}
                    </div>
                  ) : (
                    <div className="hud-conv-item__content">
                      <MarkdownContent content={msg.content} />
                    </div>
                  )}
                  <div className="hud-conv-item__meta">
                    <span className="hud-conv-item__session" title={msg.sessionKey}>
                      {msg.sessionKey.slice(0, 28)}
                    </span>
                    {msg.role !== "tool" && (msg as { streaming?: boolean }).streaming && (
                      <span className="pixel-cursor">▌</span>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );

  if (inModal) {
    return (
      <>
        {hasAny && (
          <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 8 }}>
            <button
              type="button"
              className="pixel-button"
              style={{ fontSize: 8, padding: "4px 6px", height: 22 }}
              onClick={() => markAllConversationsRead()}
              title="Mark all as read"
            >
              Mark all read
            </button>
          </div>
        )}
        {filters}
        {convList}
      </>
    );
  }

  return (
    <HudFlyout
      title="Conversations"
      subtitle={
        hasAny
          ? `${filtered.length} messages${agentFilter !== "all" ? ` · ${agentFilter}` : ""}${sessionFilter !== "all" ? ` · ${sessionFilter.slice(0, 18)}` : ""}`
          : "No agent conversations yet"
      }
      onExpand={onExpand}
      headerAction={
        hasAny ? (
          <button
            type="button"
            className="pixel-button"
            style={{ fontSize: 8, padding: "4px 6px", height: 22 }}
            onClick={() => markAllConversationsRead()}
            title="Mark all as read"
          >
            Mark all read
          </button>
        ) : null
      }
    >
      {filters}
      {convList}
    </HudFlyout>
  );
}
