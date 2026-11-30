import { z } from "zod";
import { POD_SEND_REASON_MAX } from "./send-types";

export const podSendInput = z.object({
  orderId: z.string().uuid(),
  manual: z.boolean(),
  reason: z.string().trim().max(POD_SEND_REASON_MAX).nullable(),
});
export type PodSendInput = z.infer<typeof podSendInput>;
