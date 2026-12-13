import { z } from "zod";
import { getAccountOrderSchema } from "@/lib/site/shop/account/account-orders-types";

export const getAccountReceiptSchema = getAccountOrderSchema;
export type GetAccountReceipt = z.infer<typeof getAccountReceiptSchema>;

export const AccountReceiptStatus = { Ok: "ok", None: "none", NotFound: "not_found" } as const;

export const AccountReceiptFailure = {
  LookupFailed: "account_receipt_lookup_failed",
  GatewayFailed: "account_receipt_gateway_failed",
  RateLimited: "account_receipt_rate_limited",
} as const;

export const accountReceiptRefAnswerSchema = z.union([
  z.object({
    status: z.literal(AccountReceiptStatus.Ok),
    paymentRef: z.string().regex(/^pi_[A-Za-z0-9_]+$/),
  }),
  z.object({ status: z.literal(AccountReceiptStatus.None) }),
  z.object({ status: z.literal(AccountReceiptStatus.NotFound) }),
]);

export type AccountReceiptOutcome = { ok: true; url: string } | { ok: false };
