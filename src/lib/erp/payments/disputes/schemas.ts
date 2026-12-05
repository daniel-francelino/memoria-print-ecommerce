import { z } from "zod";
import { DISPUTE_NOTE_MAX, DISPUTE_NOTE_MIN, DisputeDecisionAction } from "./types";

export const disputeOrderInput = z.object({ orderId: z.string().uuid() });
export const disputeBuildInput = z.object({ disputeId: z.string().uuid() });
export const disputePackInput = z.object({ packId: z.string().uuid() });

export const disputeDecideInput = z.object({
  packId: z.string().uuid(),
  action: z.nativeEnum(DisputeDecisionAction),
  note: z.string().trim().min(DISPUTE_NOTE_MIN).max(DISPUTE_NOTE_MAX).nullable(),
});
export type DisputeDecideInput = z.infer<typeof disputeDecideInput>;
