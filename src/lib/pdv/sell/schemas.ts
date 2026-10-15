import { z } from "zod";

import { paymentLineSchema } from "@/lib/erp/payments/schemas";
import { DeliveryMethod, PaymentTerms } from "@/lib/erp/orders/types";
import { pageField, pageSizeField } from "@/lib/shared/pagination";

const id = z.string().uuid();
const cents = z.number().int().min(0).max(100_000_000);

export const openSessionSchema = z.object({
  channel: z.string().min(2).max(31),
  fairId: id.nullable(),
  floatCents: cents,
  deviceLabel: z.string().trim().max(60).optional(),
  blindCount: z.boolean(),
});

export const sessionIdSchema = z.object({ id });

export const cashMovementSchema = z.object({
  sessionId: id,
  kind: z.enum(["supply", "withdrawal"]),
  amountCents: cents.min(1, "Indique um valor superior a zero."),
  reason: z.string().trim().min(1, "Indique o motivo.").max(200, "Use no máximo 200 caracteres."),
});

export const closeSessionSchema = z.object({
  sessionId: id,
  countedCents: cents,
  note: z.string().trim().max(300).optional(),
});

export const reopenSessionSchema = z.object({
  sessionId: id,
  reason: z.string().trim().min(1, "Indique o motivo.").max(300),
});

export const posSaleSchema = z.object({
  sessionId: id,
  customerId: id.nullable(),
  items: z
    .array(
      z.object({
        variantId: id,
        quantity: z.number().int().min(1).max(999),
        unitPriceCents: z.number().int().min(0).optional(),
      }),
    )
    .min(1, "Acrescente pelo menos um artigo.")
    .max(50),
  discountCents: z.number().int().min(0).optional(),
  discountPercent: z.number().min(0).max(100).optional(),
  zeroReason: z.string().trim().max(300).optional(),
  payments: z.array(paymentLineSchema).max(6),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  /** One key per cart: repeating a confirmation after a network failure returns the same sale. */
  idempotencyKey: z.string().min(8).max(80),
});

export const searchPosVariantsSchema = z.object({
  sessionId: id,
  /** "Sob encomenda": every active variation, made to order included, instead of what can be sold now. */
  orders: z.boolean().optional(),
  search: z.string().trim().max(80).optional(),
  categoryId: id.optional(),
  collectionId: id.optional(),
  page: z.number().int().min(1).max(500).default(1),
  pageSize: pageSizeField(60).default(24),
});

export const posCatalogMenuSchema = z.object({ sessionId: id, orders: z.boolean().optional() });

export const saleKeySchema = z.object({ key: z.string().min(8).max(80) });

export const posSessionSalesSchema = z.object({ sessionId: id });

export const posOrderSchema = z.object({
  sessionId: id,
  customerId: id,
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Indique o prazo prometido."),
  responsibleId: id,
  notes: z.string().trim().max(2000).optional(),
  deliveryMethod: z.nativeEnum(DeliveryMethod),
  paymentTerms: z.nativeEnum(PaymentTerms),
  items: z
    .array(
      z.object({
        variantId: id,
        quantity: z.number().int().min(1).max(9999),
        unitPriceCents: z.number().int().min(0).optional(),
        discountCents: z.number().int().min(0).optional(),
        briefing: z.string().trim().max(2000).optional(),
        personalization: z.string().trim().max(1000).optional(),
      }),
    )
    .min(1, "Acrescente pelo menos um artigo.")
    .max(50),
  /** The deposit received now; empty when nothing is paid yet. */
  payments: z.array(paymentLineSchema).max(6),
  /** One key per attempt: repeating the request returns the same order. */
  idempotencyKey: z.string().min(8).max(80),
});

export const posSessionHistorySchema = z.object({
  page: pageField.default(1),
  pageSize: pageSizeField().default(20),
});
