import { z } from "zod";

import { paymentLineSchema } from "@/lib/erp/payments/schemas";
import { SaleSort } from "@/lib/erp/sales/catalog";
import { SaleStatus } from "@/lib/erp/sales/types";
import { ALL } from "@/lib/shared/enums";
import { pageField, pageSizeField } from "@/lib/shared/pagination";

const id = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use uma data válida.");

export const listSalesSchema = z.object({
  page: pageField,
  pageSize: pageSizeField(),
  search: z.string().trim().max(80).optional(),
  status: z.nativeEnum(SaleStatus).or(z.literal(ALL)),
  channel: z.string().max(31).optional(),
  from: date.optional(),
  to: date.optional(),
});

export const saleIdSchema = z.object({ id });

/** Filters shared by the catalog page and its filter options (`fairId`: only what is on that stand). */
const catalogFilters = {
  fairId: id.optional(),
  search: z.string().trim().max(80).optional(),
  categoryId: id.optional(),
  collectionId: id.optional(),
  inStock: z.boolean().optional(),
};
export const saleCatalogFacetsSchema = z.object(catalogFilters);
export const searchSaleVariantsSchema = z.object({
  ...catalogFilters,
  /** Attribute name -> option name, for example `{ Tamanho: "A4" }`. */
  options: z.record(z.string().max(40), z.string().max(40)).optional(),
  sort: z.nativeEnum(SaleSort).optional(),
  page: pageField,
  pageSize: pageSizeField(),
});
export const customerSalesSchema = z.object({ customerId: id });

export const saleLineSchema = z.object({
  variantId: id,
  quantity: z
    .number({ invalid_type_error: "Indique a quantidade." })
    .int("A quantidade precisa ser um número inteiro.")
    .min(1, "A quantidade mínima é 1.")
    .max(999),
  unitPriceCents: z.number().int().min(0).optional(),
});

export const createSaleSchema = z
  .object({
    channel: z.string().min(2).max(31),
    channelRef: z.string().trim().max(120).optional(),
    customerId: id.nullable(),
    fairId: id.optional(),
    items: z.array(saleLineSchema).min(1, "Acrescente pelo menos um artigo.").max(50),
    discountCents: z.number().int().min(0).optional(),
    discountPercent: z.number().min(0).max(100).optional(),
    shippingCents: z.number().int().min(0).optional(),
    zeroReason: z.string().trim().max(300).optional(),
    payments: z.array(paymentLineSchema).max(6),
    dueDate: date.nullable(),
    /** One key per cart: repeating a confirmation after a network failure returns the same sale. */
    idempotencyKey: z.string().min(8).max(80),
  })
  .refine((value) => !(value.discountCents && value.discountPercent), {
    message: "Use uma percentagem ou um valor de desconto, não ambos.",
    path: ["discountPercent"],
  });

export const voidSaleSchema = z.object({
  id,
  reason: z.string().trim().min(1, "Indique o motivo.").max(300, "Use no máximo 300 caracteres."),
});

export const returnSchema = z.object({
  saleId: id,
  items: z
    .array(z.object({ itemId: id, quantity: z.number().int().min(1) }))
    .min(1, "Escolha pelo menos um artigo."),
  reason: z.string().trim().min(1, "Indique o motivo.").max(300, "Use no máximo 300 caracteres."),
  restock: z.boolean(),
  idempotencyKey: z.string().min(8).max(80),
});

/** What the database answers for the catalogue filters (checked before it is used). */
export const saleCatalogFacetsResultSchema = z.object({
  categories: z.array(z.object({ id: z.string(), name: z.string() })).default([]),
  collections: z.array(z.object({ id: z.string(), name: z.string() })).default([]),
  options: z.array(z.object({ attribute: z.string(), names: z.array(z.string()) })).default([]),
});
