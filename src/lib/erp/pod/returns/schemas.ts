import { z } from "zod";
import { RETURN_ITEMS_MAX, RETURN_REASON_MAX, RETURN_REASON_MIN, ReturnBearer } from "./types";

const text = z.string().trim().min(RETURN_REASON_MIN).max(RETURN_REASON_MAX);

export const returnOpenInput = z.object({
  orderId: z.string().uuid(),
  reason: text,
  items: z
    .array(z.object({ itemId: z.string().uuid(), quantity: z.number().int().min(1).max(999999) }))
    .min(1)
    .max(RETURN_ITEMS_MAX),
});
export type ReturnOpenInput = z.infer<typeof returnOpenInput>;

export const returnDecideInput = z.discriminatedUnion("approve", [
  z.object({
    returnId: z.string().uuid(),
    version: z.number().int().positive(),
    approve: z.literal(true),
    bearer: z.nativeEnum(ReturnBearer),
    refundCents: z.number().int().positive().nullable(),
    note: text.nullable(),
  }),
  z.object({
    returnId: z.string().uuid(),
    version: z.number().int().positive(),
    approve: z.literal(false),
    note: text,
  }),
]);
export type ReturnDecideInput = z.infer<typeof returnDecideInput>;

export const returnReceiveInput = z.object({
  returnId: z.string().uuid(),
  version: z.number().int().positive(),
  note: text.nullable(),
});

export const returnCloseInput = z.object({
  returnId: z.string().uuid(),
  version: z.number().int().positive(),
  note: text,
});

export const returnRefundInput = z.object({ returnId: z.string().uuid() });
export const returnListInput = z.object({ orderId: z.string().uuid() });
