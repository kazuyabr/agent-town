"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import HudFlyout from "./HudFlyout";

interface Meeting {
  id: string;
  townId: string;
  roomId: string | null;
  title: string;
  status: "open" | "ended";
  createdBy: string | null;
  createdAt: string;
  endedAt: string | null;
}

interface RoomOption {
  id: string;
  name: string;
  type: string;
  videoCallEnabled?: boolean | number;
}

interface Participant {
  id: string;
  userId: string;
  role: string;
  joinedAt: string;
}

/**
 * Fase 6 — Reuniões.
 *
 * Os orquestradores (OpenClaw) participam por chat, sem webcam. O CEO (humano)
 * pode conectar a própria câmera/áudio (getUserMedia) e compartilhar a tela
 * (getDisplayMedia). A grade P2P entre humanos é o próximo nível: aqui a
 * reunião já guarda participantes e estado; a sinalização usa o gateway local.
 */
export default function MeetingPanel({ userId }: { userId: string }) {
  const [townId, setTownId] = useState<string | null>(null);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [rooms, setRooms] = useState<RoomOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newRoomId, setNewRoomId] = useState("");

  const [activeMeeting, setActiveMeeting] = useState<Meeting | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [camOn, setCamOn] = useState(false);
  const [camError, setCamError] = useState<string | null>(null);
  const [screenOn, setScreenOn] = useState(false);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);

  // Descobre a town e as salas
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/towns");
        if (!res.ok) throw new Error("Falha ao carregar a town");
        const data = await res.json();
        const town = Array.isArray(data.towns) ? data.towns[0] : null;
        if (!active || !town) {
          setLoading(false);
          return;
        }
        setTownId(town.id);

        const roomsRes = await fetch(`/api/rooms/${encodeURIComponent(town.slug || town.id)}`);
        if (roomsRes.ok) {
          const roomsData = await roomsRes.json();
          if (active) setRooms(Array.isArray(roomsData.rooms) ? roomsData.rooms : []);
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Erro ao carregar a town");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const loadMeetings = useCallback(async () => {
    if (!townId) return;
    try {
      const res = await fetch(`/api/meetings?townId=${encodeURIComponent(townId)}`);
      if (!res.ok) return;
      const data = await res.json();
      setMeetings(Array.isArray(data.meetings) ? data.meetings : []);
    } catch {
      /* ignore */
    }
  }, [townId]);

  useEffect(() => {
    void loadMeetings();
  }, [loadMeetings]);

  const loadParticipants = useCallback(async (meetingId: string) => {
    try {
      const res = await fetch(`/api/meetings/${meetingId}/participants`);
      if (!res.ok) return;
      const data = await res.json();
      setParticipants(Array.isArray(data.participants) ? data.participants : []);
    } catch {
      /* ignore */
    }
  }, []);

  // Polleia participantes enquanto a reunião está aberta
  useEffect(() => {
    if (!activeMeeting) return;
    void loadParticipants(activeMeeting.id);
    const timer = setInterval(() => void loadParticipants(activeMeeting.id), 5000);
    return () => clearInterval(timer);
  }, [activeMeeting, loadParticipants]);

  // Limpa streams ao fechar
  useEffect(() => {
    return () => {
      camStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const createMeeting = useCallback(async () => {
    if (!townId) return;
    setCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/meetings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ townId, roomId: newRoomId || undefined, title: newTitle.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Falha ao criar a reunião");
      setNewTitle("");
      setNewRoomId("");
      await loadMeetings();
      if (data.meeting) void joinMeeting(data.meeting);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao criar a reunião");
    } finally {
      setCreating(false);
    }
  }, [townId, newTitle, newRoomId, loadMeetings]);

  const joinMeeting = useCallback(
    async (meeting: Meeting) => {
      setError(null);
      try {
        const res = await fetch(`/api/meetings/${meeting.id}/participants`, {
          method: "POST",
        });
        if (!res.ok) throw new Error("Falha ao entrar na reunião");
        setActiveMeeting(meeting);
        await loadParticipants(meeting.id);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Erro ao entrar na reunião");
      }
    },
    [loadParticipants],
  );

  const leaveMeeting = useCallback(async () => {
    if (!activeMeeting) return;
    try {
      await fetch(`/api/meetings/${activeMeeting.id}/participants`, { method: "DELETE" });
    } catch {
      /* ignore */
    }
    stopCam();
    stopScreen();
    setActiveMeeting(null);
    setParticipants([]);
  }, [activeMeeting]);

  const endMeeting = useCallback(async () => {
    if (!activeMeeting) return;
    try {
      await fetch(`/api/meetings/${activeMeeting.id}/end`, { method: "POST" });
    } catch {
      /* ignore */
    }
    stopCam();
    stopScreen();
    setActiveMeeting(null);
    setParticipants([]);
    await loadMeetings();
  }, [activeMeeting, loadMeetings]);

  function stopCam() {
    camStreamRef.current?.getTracks().forEach((t) => t.stop());
    camStreamRef.current = null;
    setCamOn(false);
  }

  function stopScreen() {
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    setScreenOn(false);
  }

  const toggleCam = useCallback(async () => {
    if (camOn) {
      stopCam();
      return;
    }
    setCamError(null);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Este navegador não suporta câmera/microfone.");
      }
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      camStreamRef.current = stream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
        await localVideoRef.current.play().catch(() => {});
      }
      setCamOn(true);
    } catch (err) {
      setCamError(
        err instanceof Error ? err.message : "Não foi possível acessar a câmera.",
      );
    }
  }, [camOn]);

  const toggleScreen = useCallback(async () => {
    if (screenOn) {
      stopScreen();
      return;
    }
    try {
      if (!navigator.mediaDevices?.getDisplayMedia) {
        throw new Error("Este navegador não suporta compartilhamento de tela.");
      }
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      screenStreamRef.current = stream;
      if (screenVideoRef.current) {
        screenVideoRef.current.srcObject = stream;
        await screenVideoRef.current.play().catch(() => {});
      }
      setScreenOn(true);
    } catch (err) {
      setCamError(err instanceof Error ? err.message : "Não foi possível compartilhar a tela.");
    }
  }, [screenOn]);

  if (loading) {
    return (
      <HudFlyout title="Reuniões" subtitle="Carregando…">
        <div style={{ fontSize: 9, color: "var(--pixel-muted)" }}>Carregando…</div>
      </HudFlyout>
    );
  }

  // ── Sala de reunião ativa ────────────────────────────────
  if (activeMeeting) {
    return (
      <HudFlyout
        title={activeMeeting.title}
        subtitle={`Reunião aberta · ${participants.length} participante(s)`}
        headerAction={
          <div style={{ display: "flex", gap: 6 }}>
            <button
              type="button"
              className="pixel-button"
              style={{ fontSize: 8, padding: "4px 8px" }}
              onClick={() => void leaveMeeting()}
            >
              Sair
            </button>
            {activeMeeting.createdBy === userId && (
              <button
                type="button"
                className="pixel-button pixel-button--primary"
                style={{ fontSize: 8, padding: "4px 8px" }}
                onClick={() => void endMeeting()}
              >
                Encerrar
              </button>
            )}
          </div>
        }
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: 9 }}>
          {/* Vídeo local (webcam do CEO) */}
          <div
            style={{
              position: "relative",
              width: "100%",
              maxWidth: 280,
              aspectRatio: "16 / 9",
              background: "#0d0c0a",
              border: "1px solid var(--pixel-line)",
              borderRadius: 4,
              overflow: "hidden",
              alignSelf: "center",
            }}
          >
            <video
              ref={localVideoRef}
              muted
              playsInline
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                display: camOn ? "block" : "none",
              }}
            />
            {!camOn && (
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  color: "var(--pixel-muted)",
                }}
              >
                <span style={{ fontSize: 24 }}>📷</span>
                <span style={{ fontSize: 8 }}>Câmera desligada</span>
              </div>
            )}
          </div>

          {camError && <div style={{ color: "var(--pixel-red)", fontSize: 8 }}>{camError}</div>}

          {/* Compartilhamento de tela */}
          {screenOn && (
            <video
              ref={screenVideoRef}
              muted
              playsInline
              style={{
                width: "100%",
                border: "1px solid var(--pixel-accent)",
                borderRadius: 4,
                background: "#0d0c0a",
              }}
            />
          )}

          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button
              type="button"
              className="pixel-button"
              style={{ fontSize: 8, padding: "5px 8px" }}
              onClick={() => void toggleCam()}
            >
              {camOn ? "Desligar câmera" : "Ligar câmera"}
            </button>
            <button
              type="button"
              className="pixel-button"
              style={{ fontSize: 8, padding: "5px 8px" }}
              onClick={() => void toggleScreen()}
            >
              {screenOn ? "Parar de compartilhar" : "Compartilhar tela"}
            </button>
          </div>

          {/* Participantes */}
          <div>
            <div style={{ color: "var(--pixel-text)", fontWeight: 700, marginBottom: 4 }}>
              Participantes ({participants.length})
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
              {participants.map((p) => (
                <div
                  key={p.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 8,
                    padding: "3px 6px",
                    border: "1px solid var(--pixel-line)",
                    borderRadius: 3,
                    color: "var(--pixel-muted)",
                  }}
                >
                  <span>{p.role === "host" ? "👑 " : ""}{p.userId === userId ? "Você" : p.userId}</span>
                  <span>{p.role}</span>
                </div>
              ))}
            </div>
          </div>

          <div
            style={{
              borderTop: "1px solid var(--pixel-line)",
              paddingTop: 6,
              fontSize: 8,
              color: "var(--pixel-muted)",
            }}
          >
            🎥 Orquestradores participam por chat (sem webcam). A grade de vídeo P2P entre
            humanos é o próximo nível desta fase.
          </div>
        </div>
      </HudFlyout>
    );
  }

  // ── Lista de reuniões ─────────────────────────────────────
  return (
    <HudFlyout
      title="Reuniões"
      subtitle={`${meetings.filter((m) => m.status === "open").length} aberta(s)`}
      headerAction={
        <button
          type="button"
          className="pixel-button pixel-button--primary"
          style={{ fontSize: 8, padding: "4px 8px" }}
          onClick={() => void createMeeting()}
          disabled={creating || !townId}
        >
          {creating ? "Criando…" : "Nova reunião"}
        </button>
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: 9 }}>
        {error && <div style={{ color: "var(--pixel-red)" }}>{error}</div>}

        <input
          className="pixel-input"
          type="text"
          placeholder="Título da reunião (opcional)"
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          style={{ fontSize: 9, padding: "4px 6px", height: 28, minHeight: 0 }}
          aria-label="Título da reunião"
        />
        <select
          value={newRoomId}
          onChange={(e) => setNewRoomId(e.target.value)}
          className="pixel-input"
          style={{ fontSize: 9, padding: "4px 6px", height: 28, minHeight: 0 }}
          aria-label="Sala da reunião"
        >
          <option value="">Sem sala vinculada</option>
          {rooms.map((room) => (
            <option key={room.id} value={room.id}>
              {room.name} ({room.type})
            </option>
          ))}
        </select>

        <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 4 }}>
          {meetings.length === 0 && (
            <div style={{ color: "var(--pixel-muted)", fontSize: 9 }}>
              Nenhuma reunião ainda. Clique em &quot;Nova reunião&quot; para começar.
            </div>
          )}
          {meetings.map((meeting) => (
            <div
              key={meeting.id}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                padding: "5px 8px",
                border: "1px solid var(--pixel-line)",
                borderRadius: 3,
                background: "rgba(255,255,255,0.03)",
              }}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <span style={{ color: "var(--pixel-text)", fontWeight: 700 }}>{meeting.title}</span>
                <span style={{ fontSize: 8, color: "var(--pixel-muted)" }}>
                  {meeting.status === "open" ? "aberta" : "encerrada"}
                </span>
              </div>
              {meeting.status === "open" && (
                <button
                  type="button"
                  className="pixel-button pixel-button--primary"
                  style={{ fontSize: 8, padding: "3px 8px" }}
                  onClick={() => void joinMeeting(meeting)}
                >
                  Entrar
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </HudFlyout>
  );
}
