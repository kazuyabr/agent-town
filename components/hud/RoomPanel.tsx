"use client";

import * as React from "react";
import { useCallback, useEffect, useState } from "react";
import type { RoomShellProps } from "@/components/game/scenes/RoomShell";
import RoomShell from "@/components/game/scenes/RoomShell";
import { gameEvents } from "@/lib/events";
import HudFlyout from "./HudFlyout";

export default function RoomPanel({ user }: { user: { id: string; name: string; role: string } }) {
  const [rooms, setRooms] = useState<RoomShellProps[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [creatingRoom, setCreatingRoom] = useState(false);
  const [creatingName, setCreatingName] = useState("");
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [townSlug, setTownSlug] = useState<string | null>(null);

  // Descobre a town do usuário logado (o slug do path "/" é "main", não a town).
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/towns");
        if (!res.ok) throw new Error("Falha ao carregar a town do usuário");
        const data = await res.json();
        const towns = Array.isArray(data.towns) ? data.towns : [];
        if (!active) return;
        if (towns.length === 0) {
          setError("Nenhuma town encontrada. Crie uma town para usar salas.");
          setLoading(false);
          return;
        }
        setTownSlug(towns[0].slug || towns[0].id);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Erro ao carregar a town.");
        setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [user.id]);

  const fetchRooms = useCallback(async () => {
    if (!townSlug) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(townSlug)}`);
      if (!res.ok) throw new Error("Falha ao carregar salas");
      const data = await res.json();
      setRooms(data.rooms || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao carregar salas");
    } finally {
      setLoading(false);
    }
  }, [townSlug]);

  useEffect(() => {
    void fetchRooms();
  }, [fetchRooms]);

  const createRoom = async () => {
    if (!townSlug) return;
    const name = creatingName.trim();
    if (!name) return;
    setCreatingRoom(true);
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(townSlug)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, type: "workspace", capacity: 4, capabilities: [] }),
      });
      if (!res.ok) throw new Error("Falha ao criar sala");
      setCreatingName("");
      setShowCreateModal(false);
      await fetchRooms();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao criar sala");
    } finally {
      setCreatingRoom(false);
    }
  };

  return (
    <>
      <HudFlyout
        title="Salas"
        subtitle={`${rooms.length} sala(s)`}
        headerAction={
          <button
            type="button"
            className="pixel-button pixel-button--primary"
            style={{ fontSize: 9, padding: "4px 8px" }}
            disabled={creatingRoom || loading}
            onClick={() => setShowCreateModal(true)}
          >
            Criar sala
          </button>
        }
      >
        {loading ? (
          <div style={{ fontSize: 9, color: "var(--pixel-muted)" }}>Carregando salas...</div>
        ) : error ? (
          <div style={{ fontSize: 9, color: "var(--pixel-red)" }}>{error}</div>
        ) : rooms.length === 0 ? (
          <div style={{ fontSize: 9, color: "var(--pixel-muted)" }}>
            Nenhuma sala ainda. Clique em &quot;Criar sala&quot; para comecar.
          </div>
        ) : (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, justifyContent: "center" }}>
            {rooms.map((room) => (
              <RoomShell
                key={room.id}
                {...room}
                selected={selectedRoomId === room.id}
                onClick={() => {
                  setSelectedRoomId(room.id);
                  gameEvents.emit("room-selected", room);
                }}
              />
            ))}
          </div>
        )}
      </HudFlyout>

      {showCreateModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 80,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "rgba(0, 0, 0, 0.6)",
            pointerEvents: "auto",
          }}
          onClick={() => {
            if (!creatingRoom) setShowCreateModal(false);
          }}
        >
          <div
            style={{
              width: 300,
              maxWidth: "92vw",
              padding: 16,
              display: "flex",
              flexDirection: "column",
              gap: 10,
              background: "var(--pixel-bg)",
              border: "2px solid var(--pixel-border)",
              borderRadius: "var(--pixel-radius)",
              boxShadow: "0 4px 20px rgba(0,0,0,0.6)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                fontSize: 11,
                fontWeight: 700,
                color: "var(--pixel-text)",
                letterSpacing: "0.5px",
                paddingBottom: 6,
                borderBottom: "1px solid var(--pixel-line)",
              }}
            >
              Nova Sala
            </div>
            <label
              style={{ fontSize: 9, color: "var(--pixel-muted)" }}
              htmlFor="new-room-name-input"
            >
              Nome da sala
            </label>
            <input
              id="new-room-name-input"
              className="pixel-input"
              type="text"
              autoFocus
              value={creatingName}
              maxLength={64}
              placeholder="Ex.: Atendimento, Dev, Financeiro"
              onChange={(e) => setCreatingName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void createRoom();
                if (e.key === "Escape" && !creatingRoom) setShowCreateModal(false);
              }}
              style={{ fontSize: 10, padding: "6px 8px" }}
              aria-label="Nome da sala"
            />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
              <button
                type="button"
                className="pixel-button"
                style={{ fontSize: 9, padding: "5px 10px" }}
                disabled={creatingRoom}
                onClick={() => setShowCreateModal(false)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="pixel-button pixel-button--primary"
                style={{ fontSize: 9, padding: "5px 10px" }}
                disabled={creatingRoom || creatingName.trim().length === 0}
                onClick={() => void createRoom()}
              >
                {creatingRoom ? "Criando..." : "Criar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}