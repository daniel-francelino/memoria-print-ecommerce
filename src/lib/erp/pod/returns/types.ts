import { z } from "zod";
import type { ValueOf } from "@/lib/shared/enums";

export const RETURN_REASON_MIN = 3;
export const RETURN_REASON_MAX = 300;
export const RETURN_ITEMS_MAX = 50;

export const ReturnState = {
  Requested: "requested",
  Approved: "approved",
  Rejected: "rejected",
  Received: "received",
  Refunded: "refunded",
  Closed: "closed",
} as const;
export type ReturnState = ValueOf<typeof ReturnState>;

export const ReturnBearer = {
  Brand: "brand",
  Customer: "customer",
} as const;
export type ReturnBearer = ValueOf<typeof ReturnBearer>;

export const returnStateLabels: Record<ReturnState, string> = {
  [ReturnState.Requested]: "Solicitada",
  [ReturnState.Approved]: "Aprovada",
  [ReturnState.Rejected]: "Recusada",
  [ReturnState.Received]: "Recebida",
  [ReturnState.Refunded]: "Reembolsada",
  [ReturnState.Closed]: "Encerrada",
};

export const returnBearerLabels: Record<ReturnBearer, string> = {
  [ReturnBearer.Brand]: "Marca",
  [ReturnBearer.Customer]: "Cliente",
};

export type ReturnRow = {
  id: string;
  state: ReturnState;
  reason: string;
  country: string;
  currency: string;
  linesCents: number;
  refundCents: number | null;
  shippingCostBearer: ReturnBearer | null;
  decisionNote: string | null;
  requestedAt: string;
  version: number;
  items: { orderItemId: string; quantity: number; valueCents: number }[];
};

export const returnRefundTargetSchema = z.object({
  receivable_id: z.string().uuid(),
  original_payment_id: z.string().uuid(),
  amount_cents: z.number().int().positive(),
  currency: z.string().min(1),
  reason: z.string().min(1),
  idempotency_key: z.string().min(1),
  replay: z.boolean(),
  other_receipts: z.number().int().nonnegative(),
  capped: z.boolean(),
});
export type ReturnRefundTarget = z.infer<typeof returnRefundTargetSchema>;

export const returnRefundLinkSchema = z.object({
  state: z.nativeEnum(ReturnState),
  refund_state: z.string().min(1),
  replay: z.boolean(),
});
