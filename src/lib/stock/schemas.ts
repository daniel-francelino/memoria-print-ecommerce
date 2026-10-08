import { z } from "zod";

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
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1).max(50),
  search: z.string().trim().max(80).optional(),
  kind: z.enum(["all", "finished_product", "packaging", "material"]),
  availability: z.enum(["all", "low", "empty", "ok"]),
  status: z.enum(["all", "active", "inactive"]),
});

const name = z.string().trim().min(2, "Indique o nome.").max(160, "Use no máximo 160 caracteres.");
const unit = z.enum(["unit", "sheet", "meter", "milliliter"]);

export const createItemSchema = z
  .object({
    name,
    kind: z.enum(["packaging", "material"]),
    unit,
    minQuantity: quantity("a quantidade mínima"),
    /** Whether quantities are counted (the stock balance and the low-stock alert). */
    trackQuantity: z.boolean(),
  })
  .refine((v) => v.unit === "meter" || v.unit === "milliliter" || Number.isInteger(v.minQuantity), {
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
  .refine((v) => v.unit === "meter" || v.unit === "milliliter" || Number.isInteger(v.minQuantity), {
    message: "O mínimo precisa ser um número inteiro para unidades e folhas.",
    path: ["minQuantity"],
  });

export const setItemStatusSchema = z.object({ id, status: z.enum(["active", "inactive"]) });
export const itemIdSchema = z.object({ id });

export const movementSchema = z.object({
  itemId: id,
  kind: z.enum(["entry", "exit", "adjustment"]),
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
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1).max(50),
  kind: z.enum(["all", "entry", "exit", "adjustment", "reversal"]),
  from: z.string().trim().optional(),
  to: z.string().trim().optional(),
  search: z.string().trim().max(80).optional(),
});
