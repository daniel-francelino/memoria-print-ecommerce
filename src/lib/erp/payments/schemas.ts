import { z } from "zod";
import { PaymentMethod } from "@/lib/erp/payments/types";
import { pageField, pageSizeField } from "@/lib/shared/pagination";

const id = z.string().uuid();
const method = z.nativeEnum(PaymentMethod);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use uma data válida.");
const cents = (message: string) =>
  z.number({ invalid_type_error: message, required_error: message }).int(message).min(1, message);

export const listReceivablesSchema = z.object({
  page: pageField,
  pageSize: pageSizeField(),
  search: z.string().trim().max(80).optional(),
  view: z.enum(["to_collect", "to_refund", "all"]),
  overdueOnly: z.boolean().optional(),
});

export const listPaymentsSchema = z.object({
  page: pageField,
  pageSize: pageSizeField(),
  search: z.string().trim().max(80).optional(),
  method: method.optional(),
  from: date.optional(),
  to: date.optional(),
});

export const receivableRefSchema = z.object({
  id: id.optional(),
  orderId: id.optional(),
  saleId: id.optional(),
});

export const paymentLineSchema = z.object({
  method,
  amountCents: cents("Indique um valor superior a zero."),
  verified: z.boolean().optional(),
  tenderedCents: z.number().int().min(0).optional(),
  reference: z.string().trim().max(120, "Use no máximo 120 caracteres.").optional(),
  effectiveDate: date.optional(),
});

export const registerPaymentsSchema = z.object({
  receivableId: id,
  lines: z.array(paymentLineSchema).min(1, "Indique pelo menos um pagamento.").max(6),
  /** One key per attempt: repeating the request never records the money twice. */
  idempotencyKey: z.string().min(8).max(80),
});

export const refundSchema = z.object({
  receivableId: id,
  amountCents: cents("Indique um valor superior a zero."),
  method,
  date: date.optional(),
  reason: z.string().trim().min(1, "Indique o motivo.").max(300, "Use no máximo 300 caracteres."),
  originalId: id.optional(),
  idempotencyKey: z.string().min(8).max(80),
});

export const reverseSchema = z.object({
  paymentId: id,
  reason: z.string().trim().min(1, "Indique o motivo.").max(300, "Use no máximo 300 caracteres."),
});
