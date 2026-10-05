import type { UserRole } from "./types";

type RoleRow = { id: string; key: string; name: string; is_system: boolean };

/** PostgREST returns a to-one join as an object (or, in some cases, a one-item array). */
export const toUserRole = (joined: unknown): UserRole | null => {
  const row = (Array.isArray(joined) ? joined[0] : joined) as RoleRow | null | undefined;
  if (!row) return null;
  return { id: row.id, key: row.key, name: row.name, isSystem: row.is_system };
};
