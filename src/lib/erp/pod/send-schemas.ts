import { z } from "zod";
import { POD_SEND_REASON_MAX, POD_SEND_REASON_MIN } from "./send-types";

export const podSendInput = z.object({
  orderId: z.string().uuid(),
  manual: z.boolean(),
  reason: z.string().trim().max(POD_SEND_REASON_MAX).nullable(),
});
export type PodSendInput = z.infer<typeof podSendInput>;

export const podResendInput = z.object({
  orderId: z.string().uuid(),
  confirmed: z.literal(true),
  reason: z.string().trim().min(POD_SEND_REASON_MIN).max(POD_SEND_REASON_MAX),
});
export type PodResendInput = z.infer<typeof podResendInput>;
