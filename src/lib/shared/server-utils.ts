import { z } from "zod";
import { dbErrorCode, dbErrorMessage, type ErrorCode } from "@/lib/shared/auth/errors";
import type { SortDirection } from "@/lib/shared/list-sort";
import { logError } from "@/lib/shared/logger";

export type { ErrorCode };

export type Failure = {
  ok: false;
  message: string;
  code: ErrorCode;
  fields?: Record<string, string>;
};

export type Result<T = object> = ({ ok: true } & T) | Failure;

export const denied = {
  ok: false,
  code: "denied",
  message: "Sem permissões para esta ação.",
} as const;

export const notFound = (message: string) => ({ ok: false, code: "not_found", message }) as const;

export const invalid = (message: string, fields?: Record<string, string>) =>
  ({ ok: false, code: "invalid", message, ...(fields ? { fields } : {}) }) as const;

export type Page<T> = { rows: T[]; total: number; page: number; pageSize: number };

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

export const cleanSearch = (search: string | undefined) =>
  (search ?? "").replace(/[,()%*\\_]/g, " ").trim();

export const rangeOf = (page: number, pageSize: number) =>
  [(page - 1) * pageSize, page * pageSize - 1] as const;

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

export function parseOutput<T>(
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
  data: unknown,
  fallback: string,
): { ok: true; value: T } | Failure {
  const parsed = schema.safeParse(data);
  if (parsed.success) return { ok: true, value: parsed.data };
  logError("unexpected database output", parsed.error.issues.slice(0, 5));
  return { ok: false, code: "unavailable", message: fallback };
}

export const valueOf = <T extends Record<string, string>>(constants: T): z.ZodType<T[keyof T]> =>
  z.custom<T[keyof T]>((value) => Object.values(constants).includes(value as string));
