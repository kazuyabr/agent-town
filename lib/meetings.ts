/**
 * Reuniões do Agent Town (Fase 6).
 *
 * Uma reunião pertence a uma town e pode estar ligada a uma sala. Os
 * orquestradores (OpenClaw) participam por chat — não têm webcam. Humanos
 * (CEO/admin) podem entrar com câmera/áudio; a grade de vídeo P2P entre
 * humanos é sinalizada pela própria reunião (WebSocket/proxy local), sem
 * Colyseus.
 *
 * Esta camada cuida apenas do estado persistido (reunião aberta, participantes,
 * encerramento). A mídia (getUserMedia) e a sinalização ficam no cliente.
 */

import type { DatabaseSync } from "node:sqlite";

export interface MeetingRow {
  id: string;
  townId: string;
  roomId: string | null;
  title: string;
  status: "open" | "ended";
  createdBy: string | null;
  createdAt: string;
  endedAt: string | null;
}

export interface MeetingParticipantRow {
  id: string;
  meetingId: string;
  userId: string;
  role: "host" | "guest";
  joinedAt: string;
}

export function getMeeting(db: DatabaseSync, meetingId: string): MeetingRow | undefined {
  return db
    .prepare(
      "SELECT id, townId, roomId, title, status, createdBy, createdAt, endedAt FROM meetings WHERE id = ?",
    )
    .get(meetingId) as MeetingRow | undefined;
}

export function listMeetings(db: DatabaseSync, townId: string): MeetingRow[] {
  return db
    .prepare(
      "SELECT id, townId, roomId, title, status, createdBy, createdAt, endedAt FROM meetings WHERE townId = ? ORDER BY createdAt DESC",
    )
    .all(townId) as unknown as MeetingRow[];
}

/** Cria uma reunião aberta e registra o criador como host (atômico). */
export function createMeeting(
  db: DatabaseSync,
  input: { townId: string; roomId?: string | null; title?: string; userId: string },
): MeetingRow {
  db.exec("BEGIN IMMEDIATE");
  try {
    const id = crypto.randomUUID();
    const title = (input.title ?? "").trim() || "Reunião";
    db.prepare(
      `INSERT INTO meetings (id, townId, roomId, title, status, createdBy)
       VALUES (?, ?, ?, ?, 'open', ?)`,
    ).run(id, input.townId, input.roomId ?? null, title, input.userId);
    db.prepare(
      "INSERT OR IGNORE INTO meeting_participants (id, meetingId, userId, role) VALUES (?, ?, ?, 'host')",
    ).run(crypto.randomUUID(), id, input.userId);
    db.exec("COMMIT");
    return getMeeting(db, id)!;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

/** Entra na reunião (idempotente por participante). */
export function joinMeeting(
  db: DatabaseSync,
  meetingId: string,
  userId: string,
): MeetingParticipantRow | null {
  const meeting = getMeeting(db, meetingId);
  if (!meeting || meeting.status !== "open") return null;
  db.prepare(
    "INSERT OR IGNORE INTO meeting_participants (id, meetingId, userId, role) VALUES (?, ?, ?, 'guest')",
  ).run(crypto.randomUUID(), meetingId, userId);
  return (
    (db
      .prepare(
        "SELECT id, meetingId, userId, role, joinedAt FROM meeting_participants WHERE meetingId = ? AND userId = ?",
      )
      .get(meetingId, userId) as MeetingParticipantRow | undefined) ?? null
  );
}

export function leaveMeeting(db: DatabaseSync, meetingId: string, userId: string): void {
  db.prepare("DELETE FROM meeting_participants WHERE meetingId = ? AND userId = ?").run(
    meetingId,
    userId,
  );
}

export function listParticipants(db: DatabaseSync, meetingId: string): MeetingParticipantRow[] {
  return db
    .prepare(
      "SELECT id, meetingId, userId, role, joinedAt FROM meeting_participants WHERE meetingId = ? ORDER BY joinedAt ASC",
    )
    .all(meetingId) as unknown as MeetingParticipantRow[];
}

export function endMeeting(db: DatabaseSync, meetingId: string): MeetingRow | undefined {
  db.prepare(
    "UPDATE meetings SET status = 'ended', endedAt = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ? AND status = 'open'",
  ).run(meetingId);
  return getMeeting(db, meetingId);
}
