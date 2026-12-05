import { z } from "zod";
import type { ValueOf } from "@/lib/shared/enums";

export const POD_CANCEL_REASON_MIN = 3;
export const POD_CANCEL_REASON_MAX = 300;
export const POD_CANCEL_LIST_LIMIT = 50;
export const POD_CANCEL_RECENT_LIMIT = 10;

export const PodCancelRpcStatus = {
  Claimed: "claimed",
  Resume: "resume",
} as const;
export type PodCancelRpcStatus = ValueOf<typeof PodCancelRpcStatus>;

export const PodCancelRecordOutcome = {
  Canceled: "canceled",
  Refused: "refused",
  Unknown: "unknown",
  NotCanceled: "not_canceled",
} as const;
export type PodCancelRecordOutcome = ValueOf<typeof PodCancelRecordOutcome>;

export const PodCancelKind = {
  Canceled: "canceled",
  Refused: "refused",
  Unconfirmed: "unconfirmed",
  NotConfigured: "not_configured",
} as const;
export type PodCancelKind = ValueOf<typeof PodCancelKind>;
export type PodCancelNoticeKind = Exclude<PodCancelKind, typeof PodCancelKind.NotConfigured>;

export const PodCancelState = {
  Submitted: "submitted",
  Accepted: "accepted",
  CancelRequested: "cancel_requested",
  Canceled: "canceled",
} as const;
export type PodCancelState = ValueOf<typeof PodCancelState>;

export const podCancelClaimSchema = z.object({
  status: z.nativeEnum(PodCancelRpcStatus),
  pod_order_id: z.string().uuid(),
  version: z.number().int().positive(),
  external_id: z.string().min(1),
  provider: z.string().min(1),
  reference_id: z.string().min(1),
});
export type PodCancelClaim = z.infer<typeof podCancelClaimSchema>;

export const podCancelRecordSchema = z.object({
  state: z.string().min(1),
  version: z.number().int().positive(),
  replay: z.boolean(),
});
export type PodCancelRecorded = z.infer<typeof podCancelRecordSchema>;

export const podCancelRefundTargetSchema = z.object({
  receivable_id: z.string().uuid(),
  original_payment_id: z.string().uuid(),
  amount_cents: z.number().int().positive(),
  currency: z.string().min(1),
  reason: z.string().min(1),
  idempotency_key: z.string().min(1),
  replay: z.boolean(),
  other_receipts: z.number().int().min(0),
});
export type PodCancelRefundTarget = z.infer<typeof podCancelRefundTargetSchema>;

export type PodCancelOutcome =
  | { kind: PodCancelNoticeKind; referenceId: string }
  | { kind: typeof PodCancelKind.NotConfigured; code: string };

export type PodCancelView = { kind: PodCancelNoticeKind; referenceId: string };

export type PodCancelRow = {
  id: string;
  orderId: string;
  orderStatus: string;
  orderNumber: string;
  referenceId: string;
  state: PodCancelState;
  version: number;
  lastError: string | null;
};

export type PodCancelRows = { rows: PodCancelRow[] };

export type PodCancelRefundView = {
  state: string;
  otherReceipts: number;
  verifying: boolean;
  notice: string | null;
};

export const PodCancelNotice = {
  Success: "success",
  Warning: "warning",
} as const;
export type PodCancelNotice = ValueOf<typeof PodCancelNotice>;

export const podCancelNotices: Record<
  PodCancelNoticeKind,
  { tone: PodCancelNotice; message: string }
> = {
  [PodCancelKind.Canceled]: {
    tone: PodCancelNotice.Success,
    message: "A Gelato confirmou o cancelamento. O reembolso ainda precisa ser pedido.",
  },
  [PodCancelKind.Refused]: {
    tone: PodCancelNotice.Warning,
    message:
      "A Gelato não cancelou: o pedido já está em produção. Uma ocorrência foi aberta para a equipe.",
  },
  [PodCancelKind.Unconfirmed]: {
    tone: PodCancelNotice.Warning,
    message:
      "A Gelato ainda não confirmou o cancelamento. Não reembolse nem reenvie: use “Conferir cancelamento” mais tarde ou, se a Gelato não recebeu o pedido, “Marcar como não cancelado”.",
  },
};

export const podCancelStateLabels: Record<PodCancelState, string> = {
  [PodCancelState.Submitted]: "Enviado à Gelato",
  [PodCancelState.Accepted]: "Aceito pela Gelato",
  [PodCancelState.CancelRequested]: "Cancelamento pedido, sem confirmação",
  [PodCancelState.Canceled]: "Cancelado na Gelato",
};

export const podCancelStateLabelOf = (state: string) =>
  podCancelStateLabels[state as PodCancelState] ?? state;
