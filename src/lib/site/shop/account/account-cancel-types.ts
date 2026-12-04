import { z } from "zod";
import { getAccountOrderSchema } from "@/lib/site/shop/account/account-orders-types";

export const cancelAccountOrderSchema = getAccountOrderSchema;
export type CancelAccountOrder = z.infer<typeof cancelAccountOrderSchema>;

export const AccountCancelStatus = { Ok: "ok", NotEligible: "not_eligible" } as const;

export const AccountCancelFailure = {
  RateLimited: "account_cancel_rate_limited",
  StateFailed: "account_cancel_state_failed",
  StateInvalid: "account_cancel_state_invalid",
  PrepareFailed: "account_cancel_prepare_failed",
  GatewayUnavailable: "account_cancel_gateway_unavailable",
} as const;

export const AccountCancelKind = {
  Cancelled: "cancelled",
  Verifying: "verifying",
  NotEligible: "not_eligible",
  Failed: "failed",
} as const;
export type AccountCancelKind = (typeof AccountCancelKind)[keyof typeof AccountCancelKind];

export const AccountCancelRefundState = {
  None: "none",
  Pending: "pending",
  Succeeded: "succeeded",
  Failed: "failed",
} as const;
export type AccountCancelRefundState =
  (typeof AccountCancelRefundState)[keyof typeof AccountCancelRefundState];

export const accountCancelStateSchema = z
  .object({
    status: z.literal(AccountCancelStatus.Ok),
    eligible: z.boolean(),
    refund_state: z.enum([
      AccountCancelRefundState.None,
      AccountCancelRefundState.Pending,
      AccountCancelRefundState.Succeeded,
      AccountCancelRefundState.Failed,
    ]),
  })
  .strict();

export const accountCancelPrepareSchema = z.union([
  z.object({
    status: z.literal(AccountCancelStatus.Ok),
    replay: z.boolean(),
    refund: z.object({
      refund_id: z.string().uuid(),
      state: z.string(),
      receivable_id: z.string().uuid(),
      original_payment_id: z.string().uuid(),
      payment_external_ref: z.string().nullish(),
      amount_cents: z.number().int().positive(),
      currency: z.string().min(1),
    }),
  }),
  z.object({ status: z.literal(AccountCancelStatus.NotEligible) }),
]);

export type AccountCancelStateOutcome = {
  eligible: boolean;
  refundState: AccountCancelRefundState;
};
export type AccountCancelOutcome = { kind: AccountCancelKind };
