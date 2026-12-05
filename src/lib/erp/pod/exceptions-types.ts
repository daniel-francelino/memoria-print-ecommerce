import { z } from "zod";
import type { ValueOf } from "@/lib/shared/enums";

export const PodExceptionKind = {
  DeliveryFailed: "delivery_failed",
  CustomsHeld: "customs_held",
  AddressIssue: "address_issue",
  Returned: "returned",
  ProviderFailed: "provider_failed",
} as const;
export type PodExceptionKind = ValueOf<typeof PodExceptionKind>;

export const PodExceptionOpenKind = {
  DeliveryFailed: PodExceptionKind.DeliveryFailed,
  CustomsHeld: PodExceptionKind.CustomsHeld,
  AddressIssue: PodExceptionKind.AddressIssue,
  Returned: PodExceptionKind.Returned,
} as const;
export type PodExceptionOpenKind = ValueOf<typeof PodExceptionOpenKind>;

export const PodExceptionState = {
  Open: "open",
  Resolved: "resolved",
} as const;
export type PodExceptionState = ValueOf<typeof PodExceptionState>;

export const PodExceptionLogType = {
  Opened: "opened",
  Note: "note",
  Cost: "cost",
  Resolved: "resolved",
} as const;
export type PodExceptionLogType = ValueOf<typeof PodExceptionLogType>;

export const PodExceptionCostKind = {
  Reshipment: "reshipment",
  ReturnShipping: "return_shipping",
  CustomsDuty: "customs_duty",
} as const;
export type PodExceptionCostKind = ValueOf<typeof PodExceptionCostKind>;

export const PodExceptionCostBearer = {
  Brand: "brand",
  Customer: "customer",
  GelatoClaim: "gelato_claim",
} as const;
export type PodExceptionCostBearer = ValueOf<typeof PodExceptionCostBearer>;

export const POD_EXCEPTION_COST_KEY_MIN = 8;
export const POD_EXCEPTION_COST_KEY_MAX = 100;
export const POD_EXCEPTION_COST_CENTS_MAX = 2_147_483_647;
export const POD_EXCEPTION_COST_CURRENCY_LENGTH = 3;

export const podExceptionCostKindLabels: Record<PodExceptionCostKind, string> = {
  [PodExceptionCostKind.Reshipment]: "Reenvio",
  [PodExceptionCostKind.ReturnShipping]: "Frete de retorno",
  [PodExceptionCostKind.CustomsDuty]: "Taxas e impostos de importação",
};

export const podExceptionCostBearerLabels: Record<PodExceptionCostBearer, string> = {
  [PodExceptionCostBearer.Brand]: "Marca",
  [PodExceptionCostBearer.Customer]: "Cliente",
  [PodExceptionCostBearer.GelatoClaim]: "Gelato (reclamação)",
};

export const POD_EXCEPTION_ORDER_MAX = 40;
export const POD_EXCEPTION_TEXT_MIN = 3;
export const POD_EXCEPTION_TEXT_MAX = 300;
export const POD_EXCEPTION_OPEN_LIMIT = 100;
export const POD_EXCEPTION_RECENT_LIMIT = 10;

export const podExceptionKindLabels: Record<PodExceptionKind, string> = {
  [PodExceptionKind.DeliveryFailed]: "Entrega não concluída",
  [PodExceptionKind.CustomsHeld]: "Retido na alfândega",
  [PodExceptionKind.AddressIssue]: "Endereço com problema",
  [PodExceptionKind.Returned]: "Devolvido ao remetente",
  [PodExceptionKind.ProviderFailed]: "Falha na produção",
};

export const podExceptionKindLabelOf = (kind: string) =>
  podExceptionKindLabels[kind as PodExceptionKind] ?? kind;

export const podExceptionLogEntrySchema = z.object({
  at: z.string(),
  type: z.nativeEnum(PodExceptionLogType),
  text: z.string().optional(),
  url: z.string().optional(),
});

export const podExceptionRowSchema = z.object({
  id: z.string().uuid(),
  order_id: z.string().uuid(),
  kind: z.string().min(1),
  state: z.nativeEnum(PodExceptionState),
  carrier: z.string().nullable(),
  note: z.string().nullable(),
  action_log: z.array(podExceptionLogEntrySchema).catch([]),
  opened_at: z.string(),
  resolved_at: z.string().nullable(),
  version: z.number().int().positive(),
});
export type PodExceptionRow = z.infer<typeof podExceptionRowSchema>;

export const podExceptionRecordSchema = z.object({
  exception_id: z.string().uuid(),
  version: z.number().int().positive(),
  state: z.nativeEnum(PodExceptionState),
  replay: z.boolean(),
});
export type PodExceptionRecord = z.infer<typeof podExceptionRecordSchema>;

export type PodExceptionEntry = {
  at: string;
  type: PodExceptionLogType;
  text: string | null;
  url: string | null;
};

export type PodExceptionView = {
  id: string;
  orderId: string;
  orderNumber: string;
  kind: string;
  state: PodExceptionState;
  carrier: string | null;
  openedAt: string;
  resolvedAt: string | null;
  version: number;
  entries: PodExceptionEntry[];
};

export type PodExceptionList = { open: PodExceptionView[]; recent: PodExceptionView[] };

export type PodExceptionResult = { version: number; replay: boolean };

export const podExceptionViewOf = (
  row: PodExceptionRow,
  orderNumber: string,
): PodExceptionView => ({
  id: row.id,
  orderId: row.order_id,
  orderNumber,
  kind: row.kind,
  state: row.state,
  carrier: row.carrier,
  openedAt: row.opened_at,
  resolvedAt: row.resolved_at,
  version: row.version,
  entries: row.action_log.map((entry) => ({
    at: entry.at,
    type: entry.type,
    text: entry.text ?? null,
    url: entry.url ?? null,
  })),
});

export const podExceptionResultOf = (record: PodExceptionRecord): PodExceptionResult => ({
  version: record.version,
  replay: record.replay,
});

const MINUTE_MS = 60_000;
const HOUR_MINUTES = 60;
const DAY_MINUTES = 1440;

export const podExceptionAgeLabel = (openedAt: string, now: number) => {
  const opened = Date.parse(openedAt);
  if (Number.isNaN(opened)) return "";
  const minutes = Math.max(0, Math.floor((now - opened) / MINUTE_MS));
  if (minutes < HOUR_MINUTES) return `há ${minutes} min`;
  if (minutes < DAY_MINUTES) return `há ${Math.floor(minutes / HOUR_MINUTES)} h`;
  return `há ${Math.floor(minutes / DAY_MINUTES)} d`;
};

export const podExceptionReprintRowSchema = z.object({
  pod_order_id: z.string().uuid(),
  reason_code: z.string(),
  cost_bearer: z.string(),
  created_at: z.string(),
});

export type PodExceptionReprintOption = {
  podOrderId: string;
  reasonCode: string;
  bearer: string;
  createdAt: string;
};
