import { z } from "zod";

export const TrackingStatus = { Sent: "sent", Ok: "ok", Invalid: "invalid" } as const;

export const TRACKING_REQUEST_MESSAGE =
  "Se os dados conferirem, enviamos um código para o seu e-mail. Ele vale por 15 minutos.";
export const TRACKING_INVALID_MESSAGE =
  "Não foi possível confirmar. Confira o pedido, o e-mail e o código e tente de novo.";
export const TRACKING_TOO_MANY_MESSAGE = "Muitas tentativas. Aguarde um instante e tente de novo.";

const ORDER_REF_MAX = 40;
const EMAIL_MAX = 254;
const CODE_PATTERN = /^[0-9]{6}$/;

const orderRef = z.string().trim().min(1).max(ORDER_REF_MAX);
const email = z.string().trim().email().max(EMAIL_MAX);

export const trackingRequestSchema = z.object({ order: orderRef, email });
export type TrackingRequest = z.infer<typeof trackingRequestSchema>;

export const trackingVerifySchema = z.object({
  order: orderRef,
  email,
  code: z.string().trim().regex(CODE_PATTERN),
});
export type TrackingVerify = z.infer<typeof trackingVerifySchema>;

export const trackingLineSchema = z.object({
  name: z.string(),
  quantity: z.number().int(),
  lineCents: z.number().int(),
});

export const trackingOrderObjectSchema = z.object({
  code: z.string(),
  status: z.string(),
  stage: z.string().optional(),
  createdAt: z.string(),
  confirmedAt: z.string().nullable(),
  completedAt: z.string().nullable(),
  cancelledAt: z.string().nullable(),
  deliveryMethod: z.string(),
  currency: z.string(),
  etaMinDays: z.number().int().nullable(),
  etaMaxDays: z.number().int().nullable(),
  chargesCents: z.number().int(),
  totalCents: z.number().int(),
  lines: z.array(trackingLineSchema),
});

export const trackingOrderSchema = trackingOrderObjectSchema.transform((order) => ({
  ...order,
  number: order.code,
}));
export type TrackingOrder = z.infer<typeof trackingOrderSchema>;

export const trackingVerifyAnswerSchema = z.union([
  z.object({ status: z.literal(TrackingStatus.Ok), order: trackingOrderSchema }),
  z.object({ status: z.literal(TrackingStatus.Invalid) }),
]);

export type TrackingRequestOutcome = { ok: true; message: string } | { ok: false; message: string };
export type TrackingVerifyOutcome =
  { ok: true; order: TrackingOrder } | { ok: false; message: string };
