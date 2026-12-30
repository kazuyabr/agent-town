import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import { SCHEMA_SQL } from "../db/schema";
import { migrateGovernance } from "../db/governance-migration";
import { migrateExpansion } from "../db/expansion-migration";
import {
  createMeeting,
  endMeeting,
  getMeeting,
  joinMeeting,
  leaveMeeting,
  listMeetings,
  listParticipants,
} from "../meetings";

const databases: DatabaseSync[] = [];

function createDb(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  databases.push(db);
  db.exec(SCHEMA_SQL);
  db.exec(`
    INSERT INTO users (id, email, name, passwordHash, role)
    VALUES ('u1', 'u1@example.test', 'User One', 'hash', 'user'),
           ('u2', 'u2@example.test', 'User Two', 'hash', 'user');
  `);
  migrateGovernance(db);
  migrateExpansion(db);
  db.exec(`
    INSERT INTO towns (id, userId, slug, name)
    VALUES ('town-1', 'u1', 'town-one', 'Town One');
  `);
  return db;
}

afterEach(() => {
  for (const db of databases.splice(0)) db.close();
});

describe("meetings", () => {
  it("creates an open meeting and registers the creator as host", () => {
    const db = createDb();
    const meeting = createMeeting(db, {
      townId: "town-1",
      title: "Reunião semanal",
      userId: "u1",
    });

    expect(meeting.status).toBe("open");
    expect(meeting.title).toBe("Reunião semanal");
    expect(meeting.createdBy).toBe("u1");

    const participants = listParticipants(db, meeting.id);
    expect(participants).toHaveLength(1);
    expect(participants[0].role).toBe("host");
    expect(participants[0].userId).toBe("u1");
  });

  it("uses a default title when none is provided", () => {
    const db = createDb();
    const meeting = createMeeting(db, { townId: "town-1", userId: "u1" });
    expect(meeting.title).toBe("Reunião");
  });

  it("joins additional participants idempotently", () => {
    const db = createDb();
    const meeting = createMeeting(db, { townId: "town-1", userId: "u1" });

    const joined = joinMeeting(db, meeting.id, "u2");
    expect(joined?.role).toBe("guest");

    // Joining again does not duplicate the participant.
    joinMeeting(db, meeting.id, "u2");
    expect(listParticipants(db, meeting.id)).toHaveLength(2);
  });

  it("refuses to join a meeting that has ended", () => {
    const db = createDb();
    const meeting = createMeeting(db, { townId: "town-1", userId: "u1" });
    endMeeting(db, meeting.id);

    expect(joinMeeting(db, meeting.id, "u2")).toBeNull();
  });

  it("leaves a meeting and removes the participant", () => {
    const db = createDb();
    const meeting = createMeeting(db, { townId: "town-1", userId: "u1" });
    joinMeeting(db, meeting.id, "u2");

    leaveMeeting(db, meeting.id, "u2");
    const participants = listParticipants(db, meeting.id);
    expect(participants).toHaveLength(1);
    expect(participants[0].userId).toBe("u1");
  });

  it("ends a meeting and records endedAt", () => {
    const db = createDb();
    const meeting = createMeeting(db, { townId: "town-1", userId: "u1" });

    const ended = endMeeting(db, meeting.id);
    expect(ended?.status).toBe("ended");
    expect(ended?.endedAt).not.toBeNull();
    expect(getMeeting(db, meeting.id)?.status).toBe("ended");
  });

  it("lists meetings for a town", () => {
    const db = createDb();
    createMeeting(db, { townId: "town-1", userId: "u1", title: "A" });
    createMeeting(db, { townId: "town-1", userId: "u1", title: "B" });

    const meetings = listMeetings(db, "town-1");
    expect(meetings).toHaveLength(2);
    expect(meetings.map((m) => m.title).sort()).toEqual(["A", "B"]);
  });
});
