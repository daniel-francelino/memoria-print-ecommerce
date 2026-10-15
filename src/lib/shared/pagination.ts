import { z } from "zod";

export const PAGE_SIZE_MAX = 50;

export const pageField = z.number().int().min(1);

export const pageSizeField = (max: number = PAGE_SIZE_MAX) => z.number().int().min(1).max(max);

export const paginationInput = z.object({ page: pageField, pageSize: pageSizeField() });
export type PaginationInput = z.infer<typeof paginationInput>;
