import { z } from "zod";

import { purchaseFocusSchema } from "@/lib/erp/dashboard/focus";
import { SupplierKind, SupplierStatus, PlacedVia } from "@/lib/erp/purchases/types";
import { ALL } from "@/lib/shared/enums";
import { sortParams } from "@/lib/shared/list-sort";

const id = z.string().uuid();

const optionalText = (max: number) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().trim().max(max, `Use no máximo ${max} caracteres.`).optional(),
  );

const optionalInt = (min: number, max: number, message: string) =>
  z.preprocess(
    (value) =>
      value === "" || value === null || (typeof value === "number" && Number.isNaN(value))
        ? undefined
        : value,
    z
      .number({ invalid_type_error: message })
      .int(message)
      .min(min, message)
      .max(max, message)
      .optional(),
  );

const kind = z.nativeEnum(SupplierKind);

export const supplierFormSchema = z.object({
  name: z.string().trim().min(2, "Indique o nome.").max(120, "Use no máximo 120 caracteres."),
  kind,
  contactName: optionalText(120),
  email: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().trim().email("Email inválido.").max(160).optional(),
  ),
  phone: optionalText(40),
  address: optionalText(300),
  website: optionalText(300),
  taxId: optionalText(20),
  leadTimeDays: optionalInt(0, 365, "Indique um prazo entre 0 e 365 dias."),
  minOrderCents: optionalInt(0, 100_000_000, "Indique um valor válido."),
  freeShippingCents: optionalInt(0, 100_000_000, "Indique um valor válido."),
  paymentTermsDays: optionalInt(0, 365, "Indique um prazo entre 0 e 365 dias."),
  notes: optionalText(1000),
});

export const saveSupplierSchema = supplierFormSchema.extend({ id: id.optional() });

export const listSuppliersSchema = z.object({
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1).max(50),
  search: z.string().trim().max(80).optional(),
  status: z.nativeEnum(SupplierStatus).or(z.literal(ALL)),
  kind: z.nativeEnum(SupplierKind).optional(),
  ...sortParams,
});

export const supplierIdSchema = z.object({ id });
export const setSupplierStatusSchema = z.object({ id, status: z.nativeEnum(SupplierStatus) });

export const supplierItemFormSchema = z.object({
  name: z.string().trim().min(2, "Indique o nome.").max(160, "Use no máximo 160 caracteres."),
  stockItemId: id.nullable(),
  code: optionalText(60),
  url: optionalText(400),
  unitLabel: z.string().trim().min(1, "Indique a unidade de compra.").max(30),
  unitFactor: z
    .number({ invalid_type_error: "Indique quantas unidades de estoque tem." })
    .positive("Precisa ser maior que zero."),
  priceCents: optionalInt(0, 100_000_000, "Indique um preço válido."),
  minOrderQty: z.preprocess(
    (value) => (value === "" || value === null || Number.isNaN(value) ? undefined : value),
    z.number().positive("Precisa ser maior que zero.").optional(),
  ),
  leadTimeDays: optionalInt(0, 365, "Indique um prazo entre 0 e 365 dias."),
  preferred: z.boolean(),
  status: z.nativeEnum(SupplierStatus),
});

export const saveSupplierItemSchema = supplierItemFormSchema.extend({
  id: id.optional(),
  supplierId: id,
});

export const supplierItemIdSchema = z.object({ id });
export const searchPurchasableSchema = z.object({
  search: z.string().trim().max(80).optional(),
  supplierId: id.optional(),
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(50).default(20),
});

export const listPurchasesSchema = z.object({
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1).max(50),
  search: z.string().trim().max(80).optional(),
  status: z.enum(["open", "draft", "received", "cancelled", "all"]),
  supplierId: id.optional(),
  focus: purchaseFocusSchema.optional(),
  ...sortParams,
});

export const purchaseIdSchema = z.object({ id });

const lineSchema = z.object({
  stockItemId: id.nullable(),
  supplierItemId: id.nullable(),
  description: z
    .string()
    .trim()
    .min(1, "Indique o que é.")
    .max(200, "Use no máximo 200 caracteres."),
  unitLabel: z.string().trim().min(1).max(30),
  unitFactor: z.number().positive(),
  quantity: z
    .number({ invalid_type_error: "Indique a quantidade." })
    .positive("A quantidade precisa ser maior que zero.")
    .max(1_000_000),
  unitPriceCents: z.number().int().min(0).max(100_000_000).nullable(),
});

const placedVia = z.nativeEnum(PlacedVia);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use uma data válida.");

export const savePurchaseSchema = z.object({
  id: id.optional(),
  version: z.number().int().min(1).optional(),
  supplierId: id,
  expectedOn: date.nullable(),
  placedVia: placedVia.nullable(),
  supplierRef: optionalText(120),
  shippingCents: z.number().int().min(0).max(100_000_000),
  notes: optionalText(1000),
  lines: z.array(lineSchema).min(1, "Acrescente pelo menos uma linha.").max(100),
  /** Order it straight away after saving. */
  order: z.boolean().optional(),
});

export const orderPurchaseSchema = z.object({ id, expectedOn: date.nullable() });
export const setExpectedSchema = z.object({ id, expectedOn: date.nullable() });
export const cancelPurchaseSchema = z.object({
  id,
  reason: z.string().trim().min(3, "Indique o motivo.").max(300),
});

export const receivePurchaseSchema = z.object({
  id,
  receivedOn: date,
  note: optionalText(300),
  lines: z
    .array(
      z.object({
        lineId: id,
        quantity: z.number().positive("A quantidade precisa ser maior que zero."),
        unitPriceCents: z.number().int().min(0).nullable(),
      }),
    )
    .min(1, "Indique o que chegou."),
  allowOver: z.boolean().optional(),
  idempotencyKey: z.string().min(8).max(80),
});

export const reverseReceiptSchema = z.object({
  receiptId: id,
  reason: z.string().trim().min(3, "Indique o motivo.").max(300),
});

export const createReceivedSchema = z.object({
  supplierId: id,
  receivedOn: date,
  placedVia: placedVia.nullable(),
  supplierRef: optionalText(120),
  shippingCents: z.number().int().min(0).max(100_000_000),
  notes: optionalText(1000),
  lines: z.array(lineSchema).min(1, "Acrescente pelo menos uma linha.").max(100),
  idempotencyKey: z.string().min(8).max(80),
});

export const buyFlagSchema = z.object({ itemId: id, flag: z.boolean() });
