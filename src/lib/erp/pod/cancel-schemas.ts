import { z } from "zod";
import { POD_CANCEL_REASON_MAX, POD_CANCEL_REASON_MIN } from "./cancel-types";

const reason = z.string().trim().min(POD_CANCEL_REASON_MIN).max(POD_CANCEL_REASON_MAX);

export const podCancelInput = z.object({
  podOrderId: z.string().uuid(),
  version: z.number().int().positive(),
  reason,
  confirmed: z.literal(true),
});
export type PodCancelInput = z.infer<typeof podCancelInput>;

export const podCancelResetInput = z.object({
  podOrderId: z.string().uuid(),
  version: z.number().int().positive(),
  reason,
});
export type PodCancelResetInput = z.infer<typeof podCancelResetInput>;

export const podCancelRefundInput = z.object({
  podOrderId: z.string().uuid(),
  override: z.boolean(),
  reason: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? null : value),
    reason.nullable(),
  ),
});
export type PodCancelRefundInput = z.infer<typeof podCancelRefundInput>;
