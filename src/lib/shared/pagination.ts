import { z } from "zod";

/**
 * The paging every list asks for (docs/auditoria-tipagem-contratos.md, F6): a 1-based page and a
 * page size. One definition, so the limits stay the same across the modules.
 */
export const PAGE_SIZE_MAX = 50;

export const pageField = z.number().int().min(1);

/** A page size up to `max` (default `PAGE_SIZE_MAX`); lists with bigger grids pass their own limit. */
export const pageSizeField = (max: number = PAGE_SIZE_MAX) => z.number().int().min(1).max(max);

export const paginationInput = z.object({ page: pageField, pageSize: pageSizeField() });
export type PaginationInput = z.infer<typeof paginationInput>;
