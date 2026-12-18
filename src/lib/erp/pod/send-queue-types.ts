import { z } from "zod";
import { PodSendOutcomeKind, podBlockerLabels, type PodBlocker } from "./send-types";

export const PodQueueState = {
  Pending: "pending",
  Submitting: "submitting",
  Failed: "failed",
} as const;

export const POD_QUEUE_LIMIT = 100;
export const POD_STUCK_LIMIT = 20;

export const podStuckListSchema = z.array(
  z.object({
    order_id: z.string().uuid(),
    actor: z.string().uuid(),
    manual: z.boolean(),
    reason: z.string().nullable(),
    age_minutes: z.number().int().min(0),
    last_error: z.string().nullable(),
  }),
);

export type PodQueueRows = { rows: PodQueueRow[]; truncated: boolean };

export type PodQueueRow = {
  orderId: string;
  orderNumber: string;
  orderStatus: string;
  countryCode: string | null;
  podState: string | null;
  readyAuto: boolean;
  readyManual: boolean;
  blockers: string[];
  belowFloor: boolean;
};

export type PodStuckRow = {
  lastError: string | null;
  orderId: string;
  orderNumber: string;
  ageMinutes: number;
  manual: boolean;
};

export const PodSendMode = {
  Auto: "auto",
  Manual: "manual",
  Resend: "resend",
} as const;
export type PodSendMode = (typeof PodSendMode)[keyof typeof PodSendMode];

export const sendModeOf = (row: Pick<PodQueueRow, "readyAuto" | "readyManual">) => {
  if (row.readyAuto) return PodSendMode.Auto;
  if (row.readyManual) return PodSendMode.Manual;
  return null;
};

export const queueModeOf = (row: Pick<PodQueueRow, "readyAuto" | "readyManual" | "podState">) =>
  row.podState === PodQueueState.Failed ? PodSendMode.Resend : sendModeOf(row);

export const blockerLabelsOf = (codes: string[]) =>
  codes.map((code) => podBlockerLabels[code as PodBlocker] ?? code);

export const PodSendNotice = {
  Success: "success",
  Warning: "warning",
  Error: "error",
} as const;
export type PodSendNotice = (typeof PodSendNotice)[keyof typeof PodSendNotice];

type SendState = Extract<
  PodSendOutcomeKind,
  | typeof PodSendOutcomeKind.Sent
  | typeof PodSendOutcomeKind.InProgress
  | typeof PodSendOutcomeKind.Unconfirmed
>;

export const podSendStateNotices: Record<SendState, { tone: PodSendNotice; message: string }> = {
  [PodSendOutcomeKind.Sent]: {
    tone: PodSendNotice.Success,
    message: "Pedido enviado à produção.",
  },
  [PodSendOutcomeKind.InProgress]: {
    tone: PodSendNotice.Warning,
    message: "Já existe um envio em andamento para este pedido. Aguarde alguns instantes.",
  },
  [PodSendOutcomeKind.Unconfirmed]: {
    tone: PodSendNotice.Warning,
    message:
      "A Gelato ainda não confirmou o pedido. Não envie de novo: confira o estado na Gelato.",
  },
};

type SendResultLike = { ok: true; view: { state: SendState } } | { ok: false; message: string };

export const describeSendResult = (result: SendResultLike) => {
  if (!result.ok) return { tone: PodSendNotice.Error, message: result.message };
  return podSendStateNotices[result.view.state];
};

const STUCK_CODE_PATTERN = /^[a-z0-9_.:-]{1,100}$/;
const STUCK_NOT_FOUND_PREFIX = "pod_not_found";
const STUCK_CREATE_CALLED = "pod_create_called";

export const stuckErrorLabel = (code: string | null) => {
  if (!code || !STUCK_CODE_PATTERN.test(code)) return null;
  if (code.startsWith(STUCK_NOT_FOUND_PREFIX)) return "Pedido ainda não encontrado na Gelato.";
  if (code === STUCK_CREATE_CALLED) return "Envio iniciado, sem resposta da Gelato.";
  return "Sem confirmação da Gelato.";
};

export const STUCK_NOTE =
  "Estes envios não foram confirmados pela Gelato. Não reenvie nada sem conferir o estado na Gelato: o pedido pode já ter sido criado.";

export const stuckAgeLabel = (minutes: number) => {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return `${hours} h`;
};
