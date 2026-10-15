import { z } from "zod";

import { ALL } from "@/lib/shared/enums";
import { sortParams } from "@/lib/shared/list-sort";
import {
  MATERIALS,
  MovementKind,
  StockAvailability,
  StockKind,
  StockStatus,
  StockUnit,
  isWholeUnit,
} from "./types";
import { pageField, pageSizeField } from "@/lib/shared/pagination";

const id = z.string().uuid();

const quantity = (label: string) =>
  z
    .number({ invalid_type_error: `Indique ${label}.` })
    .min(0, "A quantidade não pode ser negativa.")
    .max(999_999_999, "Valor demasiado grande.")
    .refine(
      (value) => Math.abs(value * 1000 - Math.round(value * 1000)) < 1e-6,
      "No máximo 3 casas decimais.",
    );

export const listStockSchema = z.object({
  page: pageField,
  pageSize: pageSizeField(),
  search: z.string().trim().max(80).optional(),
  kind: z.nativeEnum(StockKind).or(z.literal(ALL)).or(z.literal(MATERIALS)),
  availability: z.nativeEnum(StockAvailability).or(z.literal(ALL)),
  status: z.nativeEnum(StockStatus).or(z.literal(ALL)),
  collectionId: id.or(z.literal(ALL)),
  ...sortParams,
});

const name = z.string().trim().min(2, "Indique o nome.").max(160, "Use no máximo 160 caracteres.");
const unit = z.nativeEnum(StockUnit);

export const createItemSchema = z
  .object({
    name,
    kind: z.enum([StockKind.Packaging, StockKind.Material]),
    unit,
    minQuantity: quantity("a quantidade mínima"),
    /** Whether quantities are counted (the stock balance and the low-stock alert). */
    trackQuantity: z.boolean(),
  })
  .refine((v) => !isWholeUnit(v.unit) || Number.isInteger(v.minQuantity), {
    message: "O mínimo precisa ser um número inteiro para unidades e folhas.",
    path: ["minQuantity"],
  });

export const updateItemSchema = z
  .object({
    id,
    name,
    unit,
    minQuantity: quantity("a quantidade mínima"),
    trackQuantity: z.boolean(),
  })
  .refine((v) => !isWholeUnit(v.unit) || Number.isInteger(v.minQuantity), {
    message: "O mínimo precisa ser um número inteiro para unidades e folhas.",
    path: ["minQuantity"],
  });

export const setItemStatusSchema = z.object({ id, status: z.nativeEnum(StockStatus) });
export const itemIdSchema = z.object({ id });

export const movementSchema = z.object({
  itemId: id,
  kind: z.enum([MovementKind.Entry, MovementKind.Exit, MovementKind.Adjustment]),
  quantity: quantity("a quantidade"),
  reason: z.string().trim().min(1, "Indique o motivo.").max(300, "Use no máximo 300 caracteres."),
  occurredAt: z.string().trim().optional(),
  /** One key per attempt: repeating the request never creates a second movement. */
  idempotencyKey: z.string().min(8).max(80),
});

export const reverseSchema = z.object({
  movementId: id,
  reason: z.string().trim().min(1, "Indique o motivo.").max(300, "Use no máximo 300 caracteres."),
});

export const listMovementsSchema = z.object({
  itemId: id,
  page: pageField,
  pageSize: pageSizeField(),
  kind: z.nativeEnum(MovementKind).or(z.literal(ALL)),
  from: z.string().trim().optional(),
  to: z.string().trim().optional(),
  search: z.string().trim().max(80).optional(),
});
