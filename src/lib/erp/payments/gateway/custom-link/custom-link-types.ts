import { z } from "zod";

export const customLinkInput = z.object({
  orderId: z.string().uuid(),
  attemptId: z.string().uuid(),
});
export type CustomLinkInput = z.infer<typeof customLinkInput>;

export const customLinkSessionSchema = z.object({
  session_id: z.string().uuid(),
  external_id: z.string().nullable(),
  amount_cents: z.number().int().positive(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  expires_at: z.string(),
  superseded_external_id: z.string().nullable().optional(),
  order_number: z.string().min(1),
  customer_email: z.string().nullable(),
  language: z.string().nullable(),
});
export type CustomLinkSession = z.infer<typeof customLinkSessionSchema>;

export const customAttachInput = z.object({
  requestId: z.string().uuid(),
  orderId: z.string().uuid(),
  version: z.number().int().positive(),
});
export type CustomAttachInput = z.infer<typeof customAttachInput>;
