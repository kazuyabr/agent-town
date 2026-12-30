export type CrewTier = "main" | "worker" | "agent";

export interface CrewProfile {
  id: string;
  seatId: string;
  roleTitle: string;
  description: string;
  skills: string[];
  reportingTo: string | null;
  personality: string;
  modelPreference: string | null;
  tier: CrewTier;
  agentId: string | null;
  updatedAt: string;
}

export interface CrewProfileFields {
  seatId?: string;
  roleTitle?: string;
  description?: string;
  skills?: string[];
  reportingTo?: string | null;
  personality?: string;
  modelPreference?: string | null;
  tier?: CrewTier;
  agentId?: string | null;
}

type CrewProfileRow = Omit<CrewProfile, "skills"> & { skills: string };

const fieldLimits: Record<keyof CrewProfileFields, number> = {
  seatId: 64,
  roleTitle: 120,
  description: 1000,
  skills: 20,
  reportingTo: 64,
  personality: 2000,
  modelPreference: 128,
  tier: 0,
  agentId: 128,
};

const allowedFields = new Set(Object.keys(fieldLimits));

export function parseCrewProfileFields(
  value: unknown,
  partial: boolean,
): { fields?: CrewProfileFields; error?: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { error: "Request body must be an object" };
  }

  const record = value as Record<string, unknown>;
  const unknownFields = Object.keys(record).filter((key) => !allowedFields.has(key));
  if (unknownFields.length > 0) {
    return { error: `Unsupported field: ${unknownFields[0]}` };
  }

  if (!partial && (typeof record.seatId !== "string" || !record.seatId.trim())) {
    return { error: "seatId is required" };
  }
  if (partial && Object.keys(record).length === 0) {
    return { error: "At least one field is required" };
  }

  const fields: CrewProfileFields = {};
  for (const [key, raw] of Object.entries(record)) {
    if (key === "skills") {
      if (
        !Array.isArray(raw) ||
        raw.length > fieldLimits.skills ||
        raw.some(
          (skill) =>
            typeof skill !== "string" || !skill.trim() || skill.length > 80,
        )
      ) {
        return { error: "skills must be an array of up to 20 non-empty strings (80 characters max)" };
      }
      fields.skills = raw.map((skill) => skill.trim());
      continue;
    }

    if (key === "tier") {
      if (raw !== "main" && raw !== "worker" && raw !== "agent") {
        return { error: "tier must be main, worker, or agent" };
      }
      fields.tier = raw;
      continue;
    }

    if (key === "reportingTo" || key === "modelPreference" || key === "agentId") {
      const maxLength = fieldLimits[key];
      if (raw !== null && (typeof raw !== "string" || raw.length > maxLength)) {
        return { error: `${key} must be a string or null (max ${maxLength} characters)` };
      }
      fields[key] = typeof raw === "string" ? raw.trim() || null : null;
      continue;
    }

    if (typeof raw !== "string" || raw.length > fieldLimits[key as keyof CrewProfileFields]) {
      return {
        error: `${key} must be a string (max ${fieldLimits[key as keyof CrewProfileFields]} characters)`,
      };
    }
    if ((key === "seatId" || key === "roleTitle") && !raw.trim()) {
      return { error: `${key} cannot be empty` };
    }
    fields[key as "seatId" | "roleTitle" | "description" | "personality"] = raw.trim();
  }

  return { fields };
}

export function serializeCrewProfile(row: CrewProfileRow): CrewProfile {
  const skills: unknown = JSON.parse(row.skills);
  if (!Array.isArray(skills) || skills.some((skill) => typeof skill !== "string")) {
    throw new Error(`Invalid skills data for crew profile ${row.id}`);
  }
  return { ...row, skills };
}
