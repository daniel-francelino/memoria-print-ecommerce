import { z } from "zod";

import { dbErrorCode, dbErrorMessage, type ErrorCode } from "@/lib/shared/auth/errors";
import type { SortDirection } from "@/lib/shared/list-sort";

export type { ErrorCode };

/**
 * A failed call: `message` is the text for the person (Portuguese); `code` is what the code decides
 * on (never compare the text); `fields` carries the problems by field when the input was invalid.
 */
export type Failure = {
  ok: false;
  message: string;
  code: ErrorCode;
  fields?: Record<string, string>;
};

/** Shape returned by the server functions: `ok` plus data, or a failure for the UI. */
export type Result<T = object> = ({ ok: true } & T) | Failure;

export const denied = {
  ok: false,
  code: "denied",
  message: "Sem permissões para esta ação.",
} as const;

/** The record asked for does not exist (or is not visible to the caller). */
export const notFound = (message: string) => ({ ok: false, code: "not_found", message }) as const;

/** The input broke a rule the schema could not express; `fields` names the fields at fault. */
export const invalid = (message: string, fields?: Record<string, string>) =>
  ({ ok: false, code: "invalid", message, ...(fields ? { fields } : {}) }) as const;

/** A page of records. `total` counts every record matching the filters (not just this page). */
export type Page<T> = { rows: T[]; total: number; page: number; pageSize: number };

/** A page of records with the paging it answers to (the caller sends it back so the UI never guesses). */
export type PageWithCounts<T, C> = Page<T> & { counts: C };

export const pageOf = <T>(
  rows: T[],
  total: number,
  paging: { page: number; pageSize: number },
): Page<T> => ({ rows, total, page: paging.page, pageSize: paging.pageSize });

export const fail = (error: { message: string }, fallback?: string) =>
  ({
    ok: false,
    code: dbErrorCode(error.message),
    message: dbErrorMessage(error.message, fallback),
  }) as const;

/** Characters with a meaning in PostgREST filters and LIKE patterns are dropped from searches. */
export const cleanSearch = (search: string | undefined) =>
  (search ?? "").replace(/[,()%*\\_]/g, " ").trim();

/** Inclusive row range for `.range()` from a 1-based page. */
export const rangeOf = (page: number, pageSize: number) =>
  [(page - 1) * pageSize, page * pageSize - 1] as const;

/**
 * Applies the sort requested by a list, limited to the columns in `allowed` (request key ->
 * database column). The caller adds its default order after this, as tie-breaker.
 */
export const applySort = <
  Q extends { order: (column: string, options?: { ascending?: boolean }) => Q },
>(
  query: Q,
  request: { sort?: string | undefined; dir?: SortDirection | undefined },
  allowed: Record<string, string>,
): Q => {
  const column = request.sort ? allowed[request.sort] : undefined;
  return column ? query.order(column, { ascending: request.dir !== "desc" }) : query;
};

/**
 * Checks what the database sent (a `jsonb` result of a `rpc`, a row) against a schema before the
 * code relies on it (docs/auditoria-tipagem-contratos.md, F2). A shape that does not match is a
 * failure with a message for the person, and the detail goes to the server log.
 */
export function parseOutput<T>(
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
  data: unknown,
  fallback: string,
): { ok: true; value: T } | Failure {
  const parsed = schema.safeParse(data);
  if (parsed.success) return { ok: true, value: parsed.data };
  console.error("unexpected database output", parsed.error.issues.slice(0, 5));
  return { ok: false, code: "unavailable", message: fallback };
}

/** A schema for one of the values of a constants object (`ProductStatus`, `WeekKind`…). */
export const valueOf = <T extends Record<string, string>>(constants: T): z.ZodType<T[keyof T]> =>
  z.custom<T[keyof T]>((value) => Object.values(constants).includes(value as string));
