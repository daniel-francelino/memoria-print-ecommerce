import { z } from "zod";
import type { ValueOf } from "@/lib/shared/enums";

export const PodEventState = {
  Received: "received",
  Processing: "processing",
  Processed: "processed",
  Ignored: "ignored",
  Failed: "failed",
} as const;
export type PodEventState = ValueOf<typeof PodEventState>;

export const POD_EVENT_REASON_MIN = 3;
export const POD_EVENT_REASON_MAX = 300;
export const POD_EVENT_ALERT_ATTEMPTS = 5;
export const POD_EVENT_STUCK_HOURS = 72;
export const POD_EVENT_ALERT_LIMIT = 50;

export const podEventStateLabels: Record<PodEventState, string> = {
  [PodEventState.Received]: "Recebido",
  [PodEventState.Processing]: "Em processamento",
  [PodEventState.Processed]: "Processado",
  [PodEventState.Ignored]: "Ignorado",
  [PodEventState.Failed]: "Falhou",
};

export const podEventStateLabelOf = (state: string) =>
  podEventStateLabels[state as PodEventState] ?? state;

export const isPodEventReprocessable = (state: string) =>
  state === PodEventState.Received || state === PodEventState.Failed;

export const podEventRowSchema = z.object({
  id: z.string().uuid(),
  type: z.string(),
  state: z.string(),
  status: z.string().nullable(),
  attempts: z.number().int().nonnegative(),
  last_error: z.string().nullable(),
  received_at: z.string(),
  processed_at: z.string().nullable(),
  reprocess_count: z.number().int().nonnegative(),
});
export const podEventHistorySchema = z.array(podEventRowSchema);
export type PodEventRow = z.infer<typeof podEventRowSchema>;

export const podEventHistoryInput = z.object({ orderId: z.string().uuid() });

export const podEventReprocessInput = z.object({
  eventId: z.string().uuid(),
  attempts: z.number().int().nonnegative(),
  reason: z.string().trim().min(POD_EVENT_REASON_MIN).max(POD_EVENT_REASON_MAX),
});
export type PodEventReprocessInput = z.infer<typeof podEventReprocessInput>;

export const podEventReprocessResultSchema = z.object({
  state: z.string(),
  reprocessed: z.boolean().optional(),
});
