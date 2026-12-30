"use client";

import * as React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SessionUser } from "@/components/auth/AuthGate";
import { useStudio } from "@/lib/store";
import { gameEvents } from "@/lib/events";

/**
 * Sala do Administrador — a primeira sala componentizada do Agent Town.
 *
 * Só o admin do sistema alcança. Aqui ficam assentados os 4 orquestradores
 * do OpenClaw (source='openclaw', role='orchestrator'). O admin entra pela
 * porta (botão no HUD, visível só para ele) e sai pelo botão "voltar", de
 * volta ao mundo do jogo.
 *
 * É autocontida: busca a town do admin, faz o sync dos orquestradores do
 * OpenClaw e lista os assentos fixos. As próximas fases expandem este mesmo
 * componente (mesa, câmeras, subagentes).
 */

interface OrchestratorSeat {
  registryId: string;
  id: string;
  /** ID/identidade real do agente no OpenClaw (tratamento direto pelo companion). */
  agentId: string;
  /** Apelido exibido no frontend (Team Management) — editável pelo admin. */
  displayName: string;
  /** Nome real do agente no OpenClaw (estável; atualizado pelo sync). */
  openclawName: string;
  source: string;
  role: string;
  roleTitle?: string | null;
  model?: string | null;
  soul?: string | null;
  avatar?: string | null;
  emoji?: string | null;
  capabilities?: string | null;
  trainingDocs?: string | null;
}

interface SubagentSeat {
  id: string;
  agentId: string;
  displayName: string;
  trainingDocs: string;
  parentOrchestratorId?: string | null;
  lifecycle: string;
}

const OPENCLAW_COMPANION_BASE = "http://127.0.0.1:18789/chat/";

/** Ícone e rótulo amigável de cada capacidade/ferramenta do agente. */
const CAPABILITY_META: Record<string, { icon: string; label: string }> = {
  browser: { icon: "🌐", label: "Navegador" },
  terminal: { icon: "⌨️", label: "Terminal" },
  desk: { icon: "🖥️", label: "Área de trabalho" },
  meeting: { icon: "🎥", label: "Reunião" },
  ceo: { icon: "👑", label: "CEO" },
  funcionario: { icon: "👔", label: "Funcionário" },
  subagent: { icon: "🤖", label: "Subagentes" },
  worker: { icon: "⚙️", label: "Worker" },
};

function parseCapabilities(raw?: string | null): string[] {
  if (!raw) return [];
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

/**
 * Retrato do assento: usa a imagem representativa do próprio OpenClaw
 * (avatar no config/IDENTITY.md, ex.: data-URL webp), com fallback para o
 * emoji da identidade e, por fim, a inicial do apelido.
 */
function SeatPortrait({ seat, size = 72 }: { seat: OrchestratorSeat; size?: number }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    setBroken(false);
  }, [seat.avatar]);
  if (seat.avatar && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={seat.avatar}
        alt={seat.displayName}
        className="admin-room-portrait-img"
        width={size}
        height={size}
        onError={() => setBroken(true)}
      />
    );
  }
  if (seat.emoji) {
    return (
      <div
        className="admin-room-portrait-emoji"
        style={{ width: size, height: size }}
        aria-label={seat.displayName}
      >
        {seat.emoji}
      </div>
    );
  }
  return (
    <div
      className="admin-room-portrait-initial"
      style={{ width: size, height: size }}
      aria-label={seat.displayName}
    >
      {(seat.displayName || "?").charAt(0).toUpperCase()}
    </div>
  );
}

interface AdminRoomProps {
  user: SessionUser;
  onExit: () => void;
}

export default function AdminRoom({ user, onExit }: AdminRoomProps) {
  const { state } = useStudio();
  // A sala só funciona com o gateway do OpenClaw conectado (regra de negócio).
  const gatewayConnected = state.connection === "connected";
  const [townId, setTownId] = useState<string | null>(null);
  const [townSlug, setTownSlug] = useState<string>("");
  const [seats, setSeats] = useState<OrchestratorSeat[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingSeat, setEditingSeat] = useState<string | null>(null);
  const [draftNick, setDraftNick] = useState("");
  const [savingNick, setSavingNick] = useState(false);
  const [detailSeatId, setDetailSeatId] = useState<string | null>(null);
  const [subagents, setSubagents] = useState<SubagentSeat[]>([]);
  const [newSubagentName, setNewSubagentName] = useState("");
  const [newSubagentDocs, setNewSubagentDocs] = useState("");
  const [subagentTrainingFiles, setSubagentTrainingFiles] = useState<
    { name: string; content: string; addedAt: string }[]
  >([]);
  const [creatingSubagent, setCreatingSubagent] = useState(false);
  const [subagentError, setSubagentError] = useState<string | null>(null);

  const subagentFileInputRef = useRef<HTMLInputElement>(null);

  function readFileAsText(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error ?? new Error(`Falha ao ler ${file.name}`));
      reader.readAsText(file);
    });
  }

  function readFileAsDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error ?? new Error(`Falha ao ler ${file.name}`));
      reader.readAsDataURL(file);
    });
  }

  const TEXT_EXTENSIONS = [".txt", ".md", ".markdown", ".csv", ".json", ".log", ".yaml", ".yml"];
  const MAX_TRAINING_FILE_BYTES = 4 * 1024 * 1024;

  const handleTrainingFilesSelected = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(event.target.files ?? []);
      event.target.value = "";
      if (files.length === 0) return;
      setSubagentError(null);
      const next: { name: string; content: string; addedAt: string }[] = [];
      for (const file of files) {
        if (file.size > MAX_TRAINING_FILE_BYTES) {
          setSubagentError(`"${file.name}" excede o limite de 4 MB.`);
          continue;
        }
        try {
          const lower = file.name.toLowerCase();
          const isText = TEXT_EXTENSIONS.some((ext) => lower.endsWith(ext));
          const content = isText
            ? await readFileAsText(file)
            : `[arquivo ${file.type || "binário"}] ${file.name}\n${await readFileAsDataUrl(file)}`;
          next.push({ name: file.name, content, addedAt: new Date().toISOString() });
        } catch (err) {
          setSubagentError(err instanceof Error ? err.message : `Falha ao ler ${file.name}.`);
        }
      }
      if (next.length > 0) {
        setSubagentTrainingFiles((prev) => [...prev, ...next]);
      }
    },
    [],
  );

  // 1. Descobrir a town do admin (a sala admin pertence à town dele).
  useEffect(() => {
    let active = true;
    async function loadTown() {
      try {
        const res = await fetch("/api/towns");
        if (!res.ok) throw new Error("Não foi possível carregar a sua town.");
        const data = await res.json();
        const towns = Array.isArray(data.towns) ? data.towns : [];
        if (!active) return;
        if (towns.length === 0) {
          setError("Nenhuma town encontrada. Crie uma town antes de abrir a sala do admin.");
          setLoading(false);
          return;
        }
        const main = towns[0];
        setTownId(main.id);
        setTownSlug(main.slug ?? "");
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Erro ao carregar a town.");
        setLoading(false);
      }
    }
    loadTown();
    return () => {
      active = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    if (!townId) return;
    setLoading(true);
    setError(null);
    try {
      // Registra os orquestradores do OpenClaw na town (idempotente).
      const syncRes = await fetch(`/api/admin/agents-registry?method=sync-openclaw`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ townId }),
      });
      if (!syncRes.ok) {
        const syncData = await syncRes.json().catch(() => ({}));
        throw new Error(syncData.error ?? "Falha ao sincronizar orquestradores do OpenClaw.");
      }

      // Lista os orquestradores registrados.
      const listRes = await fetch(
        `/api/admin/agents-registry?method=list&townId=${encodeURIComponent(townId)}`,
      );
      if (!listRes.ok) throw new Error("Falha ao listar orquestradores.");
      const listData = await listRes.json();
      const rows = Array.isArray(listData.agents) ? listData.agents : [];
      setSeats(
        rows
          .filter((a: OrchestratorSeat) => a.role === "orchestrator")
          .map((a: OrchestratorSeat) => ({
            registryId: a.id,
            id: a.id,
            agentId: a.agentId,
            displayName: a.displayName || a.openclawName || a.agentId,
            openclawName: a.openclawName || a.agentId,
            source: a.source,
            role: a.role,
            roleTitle: a.roleTitle ?? null,
            model: a.model ?? null,
            soul: a.soul ?? null,
            avatar: a.avatar ?? null,
            emoji: a.emoji ?? null,
            capabilities: a.capabilities ?? null,
            trainingDocs: a.trainingDocs ?? null,
          })),
      );
      // Subagentes ativos da town (source='frontend', role='subagent').
      // Concluídos/falhos ficam no registro como histórico, mas não na cena.
      setSubagents(
        rows
          .filter(
            (a: SubagentSeat & { role: string }) =>
              a.role === "subagent" && (a.lifecycle || "active") === "active",
          )
          .map((a: SubagentSeat) => ({
            id: a.id,
            agentId: a.agentId,
            displayName: a.displayName || a.agentId,
            trainingDocs: a.trainingDocs || "[]",
            parentOrchestratorId: a.parentOrchestratorId ?? null,
            lifecycle: a.lifecycle || "active",
          })),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao carregar a sala.");
    } finally {
      setLoading(false);
    }
  }, [townId]);

  const createSubagent = useCallback(async () => {
    const name = newSubagentName.trim();
    if (!townId || !name) return;
    setCreatingSubagent(true);
    setSubagentError(null);
    try {
      const agentId = `sub-${Date.now().toString(36)}`;
      const docs = [...subagentTrainingFiles];
      if (newSubagentDocs.trim()) {
        docs.push({
          name: newSubagentDocs.trim().split("\n")[0].slice(0, 60),
          content: newSubagentDocs.trim(),
          addedAt: new Date().toISOString(),
        });
      }
      const res = await fetch(`/api/admin/agents-registry?method=create-subagent`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          townId,
          agentId,
          displayName: name,
          trainingDocs: docs.map((d) => ({
            title: d.name,
            content: d.content,
            addedAt: d.addedAt,
          })),
          parentOrchestratorId: seats[0]?.id ?? null,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? "Falha ao criar subagente.");
      }
      setNewSubagentName("");
      setNewSubagentDocs("");
      setSubagentTrainingFiles([]);
      await refresh();
    } catch (err) {
      setSubagentError(err instanceof Error ? err.message : "Erro ao criar subagente.");
    } finally {
      setCreatingSubagent(false);
    }
  }, [townId, newSubagentName, newSubagentDocs, subagentTrainingFiles, seats, refresh]);

  const finishSubagent = useCallback(
    async (sub: SubagentSeat, lifecycle: "completed" | "failed") => {
      try {
        await fetch(`/api/admin/agents-registry?method=finish-subagent`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ agentId: sub.id, lifecycle }),
        });
        setSubagents((prev) => prev.filter((s) => s.id !== sub.id));
      } catch (err) {
        setSubagentError(err instanceof Error ? err.message : "Erro ao finalizar subagente.");
      }
    },
    [],
  );

  // Recarrega os orquestradores quando a town fica conhecida
  // (só com o gateway do OpenClaw conectado).
  useEffect(() => {
    if (townId && gatewayConnected) void refresh();
  }, [townId, gatewayConnected, refresh]);

  const startRename = useCallback((seat: OrchestratorSeat) => {
    setEditingSeat(seat.id);
    setDraftNick(seat.displayName);
  }, []);

  const saveRename = useCallback(
    async (seat: OrchestratorSeat) => {
      const nick = draftNick.trim();
      if (!nick || nick === seat.displayName) {
        setEditingSeat(null);
        return;
      }
      setSavingNick(true);
      try {
        const res = await fetch(`/api/admin/agents-registry?method=rename`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ agentId: seat.id, displayName: nick }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error ?? "Falha ao salvar o apelido.");
        }
        setSeats((prev) =>
          prev.map((s) => (s.id === seat.id ? { ...s, displayName: nick } : s)),
        );
        setEditingSeat(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Erro ao salvar o apelido.");
      } finally {
        setSavingNick(false);
      }
    },
    [draftNick],
  );

  const emptyMessage = useMemo(() => {
    if (loading) return "Carregando os orquestradores do OpenClaw…";
    if (error) return "Sala indisponível no momento.";
    if (seats.length === 0) return "Nenhum orquestrador descoberto no OpenClaw.";
    return "Sala em ordem.";
  }, [loading, error, seats.length]);

  return (
    <div
      className="admin-room-overlay"
      role="dialog"
      aria-label="Sala do Administrador"
      style={{ position: "absolute", inset: 0, zIndex: 60 }}
    >
      <div
        className="admin-room-container"
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          gap: 10,
          padding: 12,
          background: "color-mix(in srgb, var(--pixel-bg) 92%, #000)",
        }}
      >
        {/* Cabeçalho */}
        <div className="admin-room-header">
          <div>
            <div style={{ fontSize: 12, color: "var(--pixel-text)" }}>
              Sala do Administrador
            </div>
            <div style={{ fontSize: 8, color: "var(--pixel-muted)", marginTop: 2 }}>
              {townSlug ? `Town: ${townSlug}` : "—"} · {user.name} · 4 orquestradores
            </div>
          </div>
          <button
            type="button"
            className="pixel-button pixel-button--primary"
            style={{ fontSize: 9, padding: "6px 10px" }}
            onClick={onExit}
            title="Voltar ao mundo do jogo"
          >
            ← Voltar ao mundo
          </button>
        </div>

        {/* Gate: a sala só é acessível com o gateway do OpenClaw conectado */}
        {!gatewayConnected ? (
          <div
            style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              textAlign: "center",
              padding: 16,
            }}
          >
            <div style={{ fontSize: 28 }} aria-hidden>
              🔌
            </div>
            <div style={{ fontSize: 11, color: "var(--pixel-text)" }}>
              Gateway do OpenClaw desconectado
            </div>
            <p style={{ fontSize: 9, color: "var(--pixel-muted)", maxWidth: 320, margin: 0 }}>
              A Sala do Administrador só reflete os orquestradores com o gateway
              conectado. Abra o painel de Conexão, conecte o gateway local e volte
              aqui.
            </p>
            <button
              type="button"
              className="pixel-button"
              style={{ fontSize: 9, padding: "6px 10px" }}
              onClick={() => gameEvents.emit("open-panel", "connection")}
            >
              Abrir painel de conexão
            </button>
          </div>
        ) : (
        /* Corpo da sala: assentos à esquerda, subagentes + atividade à direita */
        <div className="admin-room-body">
          <div className="admin-room-seats-col">
            <div className="admin-room-grid">
          {seats.map((seat) => {
            const provenance = seat.source === "frontend" ? "Frontend" : "OpenClaw";
            const isEditing = editingSeat === seat.id;
            return (
              <div
                key={seat.registryId}
                className={`admin-room-seat admin-room-seat--${seat.source}`}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                  padding: 10,
                  border: "1px solid var(--pixel-line)",
                  background: "rgba(255,255,255,0.03)",
                }}
              >
                <div className="admin-room-portrait-frame">
                  <SeatPortrait seat={seat} />
                </div>

                {/* Nick (apelido do Team Management) — editável pelo admin */}
                {isEditing ? (
                  <div
                    style={{
                      display: "flex",
                      gap: 4,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <input
                      className="pixel-input"
                      value={draftNick}
                      maxLength={64}
                      autoFocus
                      onChange={(e) => setDraftNick(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void saveRename(seat);
                        if (e.key === "Escape") setEditingSeat(null);
                      }}
                      style={{
                        fontSize: 10,
                        padding: "2px 6px",
                        width: "90%",
                        textAlign: "center",
                      }}
                      aria-label={`Apelido de ${seat.openclawName}`}
                    />
                    <button
                      type="button"
                      className="pixel-button pixel-button--primary"
                      onClick={() => void saveRename(seat)}
                      disabled={savingNick}
                      style={{ fontSize: 8, padding: "2px 6px" }}
                    >
                      OK
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => startRename(seat)}
                    title="Editar apelido (Team Management)"
                    style={{
                      fontSize: 11,
                      color: "var(--pixel-text)",
                      textAlign: "center",
                      background: "none",
                      border: "1px dashed transparent",
                      cursor: "text",
                      width: "100%",
                    }}
                  >
                    {seat.displayName}
                  </button>
                )}

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                  }}
                >
                  <span
                    className="seat-provenance-badge"
                    style={{
                      fontSize: 8,
                      padding: "2px 6px",
                      border: "1px solid var(--pixel-line)",
                      color:
                        seat.source === "openclaw"
                          ? "var(--pixel-accent)"
                          : "var(--pixel-muted)",
                    }}
                  >
                    {provenance}
                  </span>
                  <span style={{ fontSize: 8, color: "var(--pixel-muted)" }}>
                    {seat.role}
                  </span>
                </div>

                {/* Declaração de representação: quem este assento representa no OpenClaw */}
                {seat.source === "openclaw" && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    <div
                      style={{
                        fontSize: 8,
                        color: "var(--pixel-muted)",
                        textAlign: "center",
                      }}
                    >
                      representa no OpenClaw:{" "}
                      <a
                        href={`${OPENCLAW_COMPANION_BASE}${encodeURIComponent(seat.agentId)}`}
                        target="_blank"
                        rel="noreferrer"
                        style={{
                          color: "var(--pixel-accent)",
                          fontWeight: 700,
                          textDecoration: "underline",
                        }}
                        title="Abrir no OpenClaw (tratamento direto pelo nome real)"
                      >
                        {seat.openclawName}
                      </a>
                    </div>
                    {seat.openclawName !== seat.agentId && (
                      <div style={{ fontSize: 7, color: "var(--pixel-muted)", textAlign: "center" }}>
                        id: {seat.agentId}
                      </div>
                    )}
                    {seat.model && (
                      <div style={{ fontSize: 8, color: "var(--pixel-muted)", textAlign: "center" }}>
                        modelo: {seat.model}
                      </div>
                    )}
                  </div>
                )}

                <div style={{ fontSize: 8, color: "var(--pixel-muted)" }}>
                  {seat.source === "openclaw" ? "agente do OpenClaw" : "criado no frontend"}
                </div>
                <button
                  type="button"
                  className="pixel-button"
                  style={{ fontSize: 8, padding: "4px 8px", marginTop: 4 }}
                  onClick={() => setDetailSeatId(seat.id)}
                  title={`Detalhes do ${seat.roleTitle ?? seat.role}`}
                >
                  Detalhes
                </button>
              </div>
            );
          })}

          {seats.length === 0 && !loading && (
            <p className="admin-room-empty" style={{ fontSize: 9, color: "var(--pixel-muted)" }}>
              {emptyMessage}
            </p>
          )}
            </div>
          </div>

          <div className="admin-room-side">
        {/* Subagentes (Fase 3): segundo plano, com documentos de treinamento */}
        <div
          className="admin-room-subagents"
          style={{
            borderTop: "1px solid var(--pixel-line)",
            paddingTop: 10,
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <div style={{ fontSize: 10, color: "var(--pixel-text)", fontWeight: 700 }}>
            Subagentes de segundo plano ({subagents.length})
          </div>
          {subagents.length === 0 && (
            <div style={{ fontSize: 9, color: "var(--pixel-muted)" }}>
              Nenhum subagente ativo. Crie um abaixo (ele termina quando a tarefa conclui).
            </div>
          )}
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {subagents.map((sub) => (
              <div
                key={sub.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  fontSize: 9,
                  padding: "5px 8px",
                  borderRadius: 3,
                  background: "rgba(255,255,255,0.03)",
                  border: "1px solid var(--pixel-line)",
                }}
              >
                <span style={{ color: "var(--pixel-text)" }}>{sub.displayName}</span>
                <button
                  type="button"
                  className="pixel-button"
                  style={{ fontSize: 8, padding: "3px 6px" }}
                  onClick={() => void finishSubagent(sub, "completed")}
                  title="Finalizar subagente (ciclo de vida termina)"
                >
                  Concluir
                </button>
              </div>
            ))}
          </div>

          {subagentError && (
            <div style={{ fontSize: 9, color: "var(--pixel-red)" }}>{subagentError}</div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ display: "flex", gap: 6, alignItems: "stretch" }}>
              <input
                className="pixel-input"
                type="text"
                placeholder="Nome do subagente"
                value={newSubagentName}
                onChange={(e) => setNewSubagentName(e.target.value)}
                disabled={creatingSubagent}
                style={{
                  fontSize: 9,
                  padding: "0 6px",
                  flex: 1,
                  height: 30,
                  minHeight: 0,
                  lineHeight: "28px",
                }}
                aria-label="Nome do subagente"
              />
              <button
                type="button"
                className="pixel-button"
                style={{
                  fontSize: 9,
                  padding: "0 8px",
                  cursor: "pointer",
                  height: 30,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  whiteSpace: "nowrap",
                }}
                onClick={() => subagentFileInputRef.current?.click()}
                disabled={creatingSubagent}
                title="Anexar documento de treinamento (txt, md, pdf, etc.)"
              >
                📎 Anexar
                <input
                  ref={subagentFileInputRef}
                  type="file"
                  multiple
                  hidden
                  onChange={handleTrainingFilesSelected}
                  aria-label="Documento de treinamento"
                />
              </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <input
                className="pixel-input"
                type="text"
                placeholder="Texto de treinamento (opcional)"
                value={newSubagentDocs}
                onChange={(e) => setNewSubagentDocs(e.target.value)}
                disabled={creatingSubagent}
                style={{ fontSize: 9, padding: "4px 6px" }}
                aria-label="Texto de treinamento"
              />
            </div>

            {subagentTrainingFiles.length > 0 && (
              <div
                style={{
                  border: "1px solid var(--pixel-line)",
                  borderRadius: 3,
                  padding: 6,
                  background: "rgba(255,255,255,0.03)",
                  fontSize: 8,
                  color: "var(--pixel-text)",
                }}
              >
                <div
                  style={{
                    fontSize: 9,
                    color: "var(--pixel-accent)",
                    marginBottom: 4,
                    fontWeight: 700,
                  }}
                >
                  Documentos anexados ({subagentTrainingFiles.length})
                </div>
                <div
                  style={{ display: "flex", flexDirection: "column", gap: 3, maxHeight: 120, overflowY: "auto" }}
                >
                  {subagentTrainingFiles.map((f) => (
                    <div
                      key={f.addedAt}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 6,
                      }}
                    >
                      <div style={{ fontSize: 8, color: "var(--pixel-text)", maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {f.name}
                      </div>
                      <button
                        type="button"
                        className="pixel-button"
                        style={{ fontSize: 7, padding: "1px 5px" }}
                        onClick={() => {
                          setSubagentTrainingFiles((prev) => prev.filter((x) => x.addedAt !== f.addedAt));
                        }}
                        title="Remover anexo"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button
                type="button"
                className="pixel-button pixel-button--primary"
                style={{ fontSize: 9, padding: "5px 10px" }}
                onClick={() => void createSubagent()}
                disabled={creatingSubagent || newSubagentName.trim().length === 0}
                title="Criar subagente sob o orquestrador da sala"
              >
                {creatingSubagent ? "Criando…" : "Criar subagente"}
              </button>
            </div>
          </div>
        </div>

        {/* Rodapé / estado */}  
        <div className="admin-room-footer">
          <div style={{ fontSize: 8, color: "var(--pixel-muted)" }}>
            {loading ? "Sincronizando…" : `${seats.length} orquestrador(es) assentado(s)`}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              className="pixel-button"
              style={{ fontSize: 9, padding: "6px 10px" }}
              onClick={() => void refresh()}
              disabled={loading}
            >
              Atualizar
            </button>
          </div>
        </div>
          </div>
        </div>
        )}
        {/* Detalhe do orquestrador selecionado */}
        {detailSeatId && (
          <div
            className="admin-room-detail"
            style={{
              position: "absolute",
              inset: 0,
              zIndex: 70,
              background: "color-mix(in srgb, var(--pixel-bg) 96%, #000)",
              display: "flex",
              flexDirection: "column",
              gap: 10,
              padding: 12,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                paddingBottom: 6,
                borderBottom: "1px solid var(--pixel-line)",
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 700, color: "var(--pixel-text)", letterSpacing: "0.5px" }}>
                Detalhes do orquestrador
              </div>
              <button
                type="button"
                className="pixel-button"
                style={{ fontSize: 8, padding: "4px 8px" }}
                onClick={() => setDetailSeatId(null)}
                title="Fechar"
              >
                ✕
              </button>
            </div>

            <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: 10 }}>
              {detailSeatId && (() => {
                const seat = seats.find((s) => s.id === detailSeatId);
                if (!seat) return null;
                const sessions = state.sessions.filter(
                  (s) => s.key.startsWith(`agent:${seat.agentId}:`) || s.key.startsWith(`agent:main:`),
                );
                return (
                  <>
                    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                      <div className="admin-room-portrait-frame--detail">
                        <SeatPortrait seat={seat} size={44} />
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                        <div
                          style={{
                            fontSize: 13,
                            color: "var(--pixel-text)",
                            fontWeight: 700,
                            lineHeight: 1.2,
                          }}
                        >
                          {seat.displayName}
                        </div>
                        <div
                          style={{
                            fontSize: 10,
                            color: "var(--pixel-accent)",
                            fontWeight: 700,
                            lineHeight: 1.2,
                          }}
                        >
                          {seat.openclawName} (OpenClaw)
                        </div>
                        <div
                          style={{
                            fontSize: 9,
                            color: "var(--pixel-muted)",
                            fontFamily: '"Courier New", Courier, monospace',
                            letterSpacing: "0.3px",
                          }}
                        >
                          id: {seat.agentId}
                        </div>
                        {seat.model && (
                          <div
                            style={{
                              fontSize: 9,
                              color: "var(--pixel-muted)",
                            }}
                          >
                            modelo: {seat.model}
                          </div>
                        )}
                        {seat.role && (
                          <div
                            style={{
                              fontSize: 9,
                              color: "var(--pixel-muted)",
                              background: "rgba(255,255,255,0.03)",
                              padding: "2px 6px",
                              borderRadius: 3,
                              display: "inline-block",
                            }}
                          >
                            role: {seat.role}
                          </div>
                        )}
                        {seat.source && seat.source !== "openclaw" && (
                          <div
                            style={{
                              fontSize: 9,
                              color: "var(--pixel-accent)",
                              background: "rgba(255,255,255,0.03)",
                              padding: "2px 6px",
                              borderRadius: 3,
                              display: "inline-block",
                            }}
                          >
                            fonte: {seat.source}
                          </div>
                        )}
                      </div>
                    </div>

                    {seat.soul && (
                      <div>
                        <div
                          style={{
                            fontSize: 9,
                            color: "var(--pixel-text)",
                            borderBottom: "1px solid var(--pixel-line)",
                            paddingBottom: 4,
                            marginBottom: 8,
                          }}
                        >
                          SOUL.md
                        </div>
                        <pre
                          style={{
                            fontSize: 8,
                            color: "var(--pixel-text)",
                            whiteSpace: "pre-wrap",
                            wordBreak: "break-word",
                            margin: 0,
                            maxHeight: 200,
                            overflowY: "auto",
                            background: "rgba(255,255,255,0.05)",
                            padding: 10,
                            borderRadius: 3,
                            lineHeight: 1.5,
                            border: "1px solid var(--pixel-line)",
                          }}
                        >
                          {seat.soul}
                        </pre>
                      </div>
                    )}

                    {parseCapabilities(seat.capabilities).length > 0 && (
                      <div>
                        <div
                          style={{
                            fontSize: 9,
                            color: "var(--pixel-text)",
                            borderBottom: "1px solid var(--pixel-line)",
                            paddingBottom: 4,
                            marginBottom: 8,
                          }}
                        >
                          Ferramentas / Capacidades
                        </div>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                          {parseCapabilities(seat.capabilities).map((cap) => {
                            const meta = CAPABILITY_META[cap] || {
                              icon: "❓",
                              label: cap,
                            };
                            return (
                              <div
                                key={cap}
                                style={{
                                  fontSize: 8,
                                  color: "var(--pixel-text)",
                                  background: "rgba(255,255,255,0.03)",
                                  padding: "2px 7px",
                                  borderRadius: 3,
                                  border: "1px solid var(--pixel-line)",
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 4,
                                }}
                              >
                                <span>{meta.icon}</span>
                                <span>{meta.label}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div>
                      <div
                        style={{
                          fontSize: 9,
                          color: "var(--pixel-text)",
                          borderBottom: "1px solid var(--pixel-line)",
                          paddingBottom: 4,
                          marginBottom: 8,
                        }}
                      >
                        Sessões ativas ({sessions.length})
                      </div>
                      {sessions.length === 0 ? (
                        <div style={{ fontSize: 9, color: "var(--pixel-muted)" }}>
                          Nenhuma sessão ativa para este agente.
                        </div>
                      ) : (
                        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                          {sessions.map((s) => (
                            <div
                              key={s.key}
                              style={{
                                fontSize: 9,
                                color: "var(--pixel-text)",
                                padding: "4px 8px",
                                background: "rgba(255,255,255,0.03)",
                                borderRadius: 3,
                                border: "1px solid var(--pixel-line)",
                              }}
                            >
                              {s.label || s.key}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
