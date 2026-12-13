import { z } from "zod";
import { getAccountOrderSchema } from "@/lib/site/shop/account/account-orders-types";

export const ACCOUNT_REORDER_MAX_LINES = 20;

export const ACCOUNT_REORDER_ERROR_MESSAGE = "Não foi possível repetir este pedido.";
export const ACCOUNT_REORDER_NOT_FOUND_MESSAGE = "Pedido não encontrado.";
export const ACCOUNT_REORDER_CLOSED_MESSAGE = "A loja não está disponível neste momento.";
export const ACCOUNT_REORDER_EMPTY_MESSAGE = "Este pedido não tem prints para repetir.";

export const AccountReorderStatus = { Ok: "ok", None: "none", NotFound: "not_found" } as const;

export const AccountReorderFailure = {
  LinesFailed: "account_reorder_lines_failed",
  AddFailed: "account_reorder_add_failed",
  MarketFailed: "account_reorder_market_failed",
  RateLimited: "account_reorder_rate_limited",
} as const;

export const ReorderLineStatus = {
  Added: "added",
  Unavailable: "unavailable",
  Limit: "limit",
  Closed: "closed",
  Failed: "failed",
} as const;
export type ReorderLineStatus = (typeof ReorderLineStatus)[keyof typeof ReorderLineStatus];

export const ReorderFailureKind = {
  NotFound: "not_found",
  MarketClosed: "market_closed",
  Empty: "empty",
  Failed: "failed",
} as const;
export type ReorderFailureKind = (typeof ReorderFailureKind)[keyof typeof ReorderFailureKind];

export const reorderAccountOrderSchema = getAccountOrderSchema.extend({
  marketId: z.string().uuid().optional(),
});
export type ReorderAccountOrder = z.infer<typeof reorderAccountOrderSchema>;

export const reorderLineSchema = z
  .object({
    variantId: z.string().uuid(),
    name: z.string(),
    quantity: z.number().int().min(1),
  })
  .strict();
export type ReorderLine = z.infer<typeof reorderLineSchema>;

export const reorderLinesAnswerSchema = z.union([
  z
    .object({
      status: z.literal(AccountReorderStatus.Ok),
      marketId: z.string().uuid(),
      marketOpen: z.boolean(),
      lines: z.array(reorderLineSchema).max(ACCOUNT_REORDER_MAX_LINES),
    })
    .strict(),
  z.object({ status: z.literal(AccountReorderStatus.None) }),
  z.object({ status: z.literal(AccountReorderStatus.NotFound) }),
]);

export type ReorderLineResult = { name: string; status: ReorderLineStatus };

export type AccountReorderOutcome =
  | { ok: true; added: number; results: ReorderLineResult[] }
  | { ok: false; kind: ReorderFailureKind; message: string };

export type ReorderAddResult = { ok: true } | { ok: false; message: string };
