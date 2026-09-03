"use client";

import { useMemo, useState } from "react";
import { useStudio } from "@/lib/store";
import { formatRelativeTime } from "@/lib/constants";
import type { DocumentType } from "@/types/game";
import HudFlyout from "./HudFlyout";
import MarkdownContent from "./MarkdownContent";

type DocTypeFilter = DocumentType | "all";
type DocStatusFilter = "all" | "unread" | "reviewed";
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

function typeLabel(t: DocumentType): string {
  switch (t) {
    case "analysis":
      return "Analysis";
    case "report":
      return "Report";
    case "conversation":
      return "Chat";
    default:
      return "Result";
  }
}

export default function DocumentPanel({
  inModal,
  onExpand,
}: { inModal?: boolean; onExpand?: () => void } = {}) {
  const { state, markDocumentRead, markDocumentReviewed, markAllDocumentsRead } = useStudio();
  const docs = state.documents;
  const [agentFilter, setAgentFilter] = useState<string>("all");
  const [typeFilter, setTypeFilter] = useState<DocTypeFilter>("all");
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>("all");
  const [statusFilter, setStatusFilter] = useState<DocStatusFilter>("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const agents = useMemo(() => {
    const s = new Set<string>();
    for (const d of docs) if (d.agentName) s.add(d.agentName);
    return ["all", ...Array.from(s).sort()];
  }, [docs]);

  const productServices = useMemo(() => {
    const s = new Set<string>();
    for (const d of docs) if (d.productService) s.add(d.productService);
    return Array.from(s).sort();
  }, [docs]);

  const [productFilter, setProductFilter] = useState<string>("all");

  const filtered = useMemo(() => {
    return docs.filter((d) => {
      if (agentFilter !== "all" && d.agentName !== agentFilter) return false;
      if (typeFilter !== "all" && d.type !== typeFilter) return false;
      if (statusFilter === "unread" && d.readByCEO) return false;
      if (statusFilter === "reviewed" && !d.reviewedAt) return false;
      if (!isWithinPeriod(d.createdAt, periodFilter)) return false;
      if (productFilter !== "all" && d.productService !== productFilter) return false;
      return true;
    });
  }, [docs, agentFilter, typeFilter, statusFilter, periodFilter, productFilter]);

  const unreadUseful = docs.filter(
    (d) => !d.readByCEO && (d.type === "analysis" || d.type === "report"),
  ).length;

  const hasDocs = docs.length > 0;
  const hasFiltered = filtered.length > 0;

  const filters = (
    <div className="hud-doc-filters">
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
          <span>Type</span>
          <select
            className="pixel-input hud-doc-filters__select"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as DocTypeFilter)}
          >
            <option value="all">All types</option>
            <option value="task-result">Result</option>
            <option value="analysis">Analysis</option>
            <option value="report">Report</option>
            <option value="conversation">Chat</option>
          </select>
        </label>
      </div>
      <div className="hud-doc-filters__row">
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
        <label className="hud-doc-filters__field">
          <span>Status</span>
          <select
            className="pixel-input hud-doc-filters__select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as DocStatusFilter)}
          >
            <option value="all">All</option>
            <option value="unread">Unread</option>
            <option value="reviewed">Reviewed</option>
          </select>
        </label>
      </div>
      {productServices.length > 1 && (
        <div className="hud-doc-filters__row">
          <label className="hud-doc-filters__field hud-doc-filters__field--full">
            <span>Product / Service</span>
            <select
              className="pixel-input hud-doc-filters__select"
              value={productFilter}
              onChange={(e) => setProductFilter(e.target.value)}
            >
              <option value="all">All products</option>
              {productServices.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
    </div>
  );

  const docList = (
    <div className="hud-doc-list">
      {!hasFiltered ? (
        <div className="hud-empty">
          {hasDocs
            ? "No documents match filters."
            : "No documents yet. Task results will appear here."}
        </div>
      ) : (
        filtered.map((doc) => {
          const expanded = inModal || expandedId === doc.id;
          return (
            <div
              key={doc.id}
              className={`hud-doc-item ${!doc.readByCEO ? "hud-doc-item--unread" : ""} ${doc.reviewedAt ? "hud-doc-item--reviewed" : ""}`}
            >
              <button
                type="button"
                className="hud-doc-item__header"
                onClick={() => {
                  if (inModal) return;
                  const willExpand = !expanded;
                  setExpandedId(willExpand ? doc.id : null);
                  if (willExpand && !doc.readByCEO) markDocumentRead(doc.id);
                }}
              >
                <span className={`hud-doc-item__type hud-doc-item__type--${doc.type}`}>
                  {typeLabel(doc.type)}
                </span>
                <span className="hud-doc-item__title" title={doc.title}>
                  {doc.title}
                </span>
                {!doc.readByCEO && <span className="hud-doc-item__unread-dot" title="Unread" />}
              </button>
              <div className="hud-doc-item__meta">
                <span className="hud-doc-item__agent">
                  {doc.agentName}
                  {doc.agentRole ? ` · ${doc.agentRole}` : ""}
                </span>
                <span className="hud-doc-item__time">{formatRelativeTime(doc.createdAt)}</span>
              </div>
              {doc.productService && (
                <div className="hud-doc-item__product" title={doc.productService}>
                  {doc.productService}
                </div>
              )}
              {expanded && (
                <div className="hud-doc-item__body">
                  <div className="hud-doc-item__content">
                    <MarkdownContent content={doc.content} />
                  </div>
                  <div className="hud-doc-item__actions">
                    {!doc.readByCEO && (
                      <button
                        type="button"
                        className="pixel-button"
                        onClick={() => markDocumentRead(doc.id)}
                      >
                        Mark as read
                      </button>
                    )}
                    <button
                      type="button"
                      className={`pixel-button ${doc.reviewedAt ? "pixel-button--success" : ""}`}
                      onClick={() => markDocumentReviewed(doc.id)}
                      disabled={!!doc.reviewedAt}
                    >
                      {doc.reviewedAt
                        ? `Reviewed ${formatRelativeTime(doc.reviewedAt)}`
                        : "Mark as reviewed"}
                    </button>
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
        {hasDocs && (
          <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 8 }}>
            <button
              type="button"
              className="pixel-button"
              style={{ fontSize: 8, padding: "4px 6px", height: 22 }}
              onClick={() => markAllDocumentsRead()}
              title="Mark all as read"
            >
              Mark all read
            </button>
          </div>
        )}
        {filters}
        {docList}
      </>
    );
  }

  return (
    <HudFlyout
      title="Documents"
      subtitle={
        hasDocs
          ? `${filtered.length} / ${docs.length} docs${unreadUseful > 0 ? ` • ${unreadUseful} useful unread` : ""}${state.productService ? ` • ${state.productService}` : ""}`
          : state.productService
            ? `No docs yet — ${state.productService}`
            : "No documents yet"
      }
      onExpand={onExpand}
      headerAction={
        hasDocs ? (
          <button
            type="button"
            className="pixel-button"
            style={{ fontSize: 8, padding: "4px 6px", height: 22 }}
            onClick={() => markAllDocumentsRead()}
            title="Mark all as read"
          >
            Mark all read
          </button>
        ) : null
      }
      bodyClass="hud-doc-panel"
    >
      {filters}
      {docList}
    </HudFlyout>
  );
}
