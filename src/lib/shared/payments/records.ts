import type { ValueOf } from "@/lib/shared/enums";

export const PaymentSessionKind = { Receivable: "receivable", Checkout: "checkout" } as const;
export type PaymentSessionKind = ValueOf<typeof PaymentSessionKind>;

export const PaymentSessionState = {
  Created: "created",
  Open: "open",
  Processing: "processing",
  Succeeded: "succeeded",
  Failed: "failed",
  Expired: "expired",
  Canceled: "canceled",
} as const;
export type PaymentSessionState = ValueOf<typeof PaymentSessionState>;

export const GatewayEventState = {
  Received: "received",
  Processing: "processing",
  Processed: "processed",
  Ignored: "ignored",
  Failed: "failed",
} as const;
export type GatewayEventState = ValueOf<typeof GatewayEventState>;

export const PaymentRefundState = {
  Requested: "requested",
  Pending: "pending",
  Succeeded: "succeeded",
  Failed: "failed",
  Canceled: "canceled",
} as const;
export type PaymentRefundState = ValueOf<typeof PaymentRefundState>;

export const PaymentDisputeState = {
  NeedsResponse: "needs_response",
  UnderReview: "under_review",
  Won: "won",
  Lost: "lost",
  Closed: "closed",
} as const;
export type PaymentDisputeState = ValueOf<typeof PaymentDisputeState>;

export const PaymentExceptionKind = {
  AmountMismatch: "amount_mismatch",
  CurrencyMismatch: "currency_mismatch",
  OrphanPayment: "orphan_payment",
  LatePayment: "late_payment",
  SettleFailed: "settle_failed",
  RefundWithoutPayment: "refund_without_payment",
  DuplicateCharge: "duplicate_charge",
  UnknownEvent: "unknown_event",
  DisputeOpen: "dispute_open",
  DisputeLost: "dispute_lost",
} as const;
export type PaymentExceptionKind = ValueOf<typeof PaymentExceptionKind>;

export const PaymentExceptionState = { Open: "open", Resolved: "resolved" } as const;
export type PaymentExceptionState = ValueOf<typeof PaymentExceptionState>;

export const PaymentMethodDetailKey = {
  Brand: "brand",
  Country: "country",
  Funding: "funding",
  Last4: "last4",
  Network: "network",
  Type: "type",
  Wallet: "wallet",
} as const;
export type PaymentMethodDetailKey = ValueOf<typeof PaymentMethodDetailKey>;
