import { z } from "zod";
import { PaymentMethod } from "@/lib/erp/payments/types";
import { pageField, pageSizeField } from "@/lib/shared/pagination";
import { GatewayEventState } from "@/lib/shared/payments/records";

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

export const gatewayIndicatorSchema = z.object({ receivableId: id });

export const gatewayRefundSchema = z.object({
  receivableId: id,
  originalPaymentId: id,
  amountCents: cents("Indique um valor superior a zero."),
  reason: z.string().trim().min(1, "Indique o motivo.").max(300, "Use no máximo 300 caracteres."),
  idempotencyKey: z.string().min(8).max(80),
});

export const paymentExceptionsSchema = z.object({ receivableId: id.optional() });

export const resolveExceptionSchema = z.object({
  exceptionId: id,
  resolution: z
    .string()
    .trim()
    .min(3, "Indique o motivo.")
    .max(1000, "Use no máximo 1000 caracteres."),
});

export const gatewayEventsSchema = z.object({ state: z.nativeEnum(GatewayEventState).optional() });

export const reprocessEventSchema = z.object({ eventId: id });
