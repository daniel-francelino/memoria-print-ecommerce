import { z } from "zod";
import { POD_SEND_REASON_MAX, POD_SEND_REASON_MIN } from "../send-types";
import { PodReprintBearer, PodReprintReason } from "./types";

export const podReprintInput = z.object({
  podOrderId: z.string().uuid(),
  version: z.number().int().positive(),
  reasonCode: z.nativeEnum(PodReprintReason),
  bearer: z.nativeEnum(PodReprintBearer),
  note: z.string().trim().min(POD_SEND_REASON_MIN).max(POD_SEND_REASON_MAX),
  confirmed: z.literal(true),
});
export type PodReprintInput = z.infer<typeof podReprintInput>;

export const podReprintPreviewInput = z.object({ orderId: z.string().uuid() });
