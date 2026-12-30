import type { SessionUser } from "./auth";

/** Check if a session user has global Admin role. */
export function isAdmin(user: SessionUser): boolean {
  return user.role === "admin";
}
