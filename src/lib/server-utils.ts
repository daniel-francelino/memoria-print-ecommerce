import { dbErrorMessage } from "@/lib/auth/errors";

/** Shape returned by the server functions: `ok` plus data, or a message for the UI. */
export type Result<T = object> = ({ ok: true } & T) | { ok: false; message: string };

export const denied = { ok: false, message: "Sem permissões para esta ação." } as const;

/** A page of records. `total` counts every record matching the filters (not just this page). */
export type Page<T> = { rows: T[]; total: number };

export const fail = (error: { message: string }, fallback?: string) =>
  ({ ok: false, message: dbErrorMessage(error.message, fallback) }) as const;

/** Characters with a meaning in PostgREST filters and LIKE patterns are dropped from searches. */
export const cleanSearch = (search: string | undefined) =>
  (search ?? "").replace(/[,()%*\\_]/g, " ").trim();

/** Inclusive row range for `.range()` from a 1-based page. */
export const rangeOf = (page: number, pageSize: number) =>
  [(page - 1) * pageSize, page * pageSize - 1] as const;
