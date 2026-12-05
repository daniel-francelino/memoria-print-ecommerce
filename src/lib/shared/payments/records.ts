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

export const PaymentRefundConfirmState = {
  Pending: "pending",
  Succeeded: "succeeded",
  Failed: "failed",
  Canceled: "canceled",
} as const;
export type PaymentRefundConfirmState = ValueOf<typeof PaymentRefundConfirmState>;

export const PaymentRefundResult = {
  Pending: "pending",
  Succeeded: "succeeded",
  Failed: "failed",
  Canceled: "canceled",
  LedgerRejected: "ledger_rejected",
  Duplicate: "duplicate",
  Stale: "stale",
  Unchanged: "unchanged",
  Conflict: "conflict",
  ExternalMismatch: "external_mismatch",
} as const;
export type PaymentRefundResult = ValueOf<typeof PaymentRefundResult>;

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

export const PaymentExceptionReason = {
  ReceiptMissing: "receipt_missing",
  ExternalRefund: "external_refund",
  ExternalRefundTotal: "external_refund_total",
  LedgerRejected: "ledger_rejected",
  RefundFailedAfterSuccess: "refund_failed_after_success",
  RefundSucceededAfterFailed: "refund_succeeded_after_failed",
  RefundSucceededAfterCanceled: "refund_succeeded_after_canceled",
  RefundExternalIdMismatch: "refund_external_id_mismatch",
  RefundMatchedByAmount: "refund_matched_by_amount",
  RefundUnmappable: "refund_unmappable",
  RefundLookupFailed: "refund_lookup_failed",
  ChargeRefundedUnmappable: "charge_refunded_unmappable",
  ChargeRefundedBelowLedger: "charge_refunded_below_ledger",
  DisputeUnmappable: "dispute_unmappable",
  DisputePaymentMismatch: "dispute_payment_mismatch",
  DisputeExposureExceedsPayment: "dispute_exposure_exceeds_payment",
  LivemodeMismatch: "livemode_mismatch",
  ProcessingStale: "processing_stale",
  EventExhausted: "event_exhausted",
  PaymentIdMissing: "payment_id_missing",
  SessionNotAttached: "session_not_attached",
  GatewayPaidNotRecorded: "gateway_paid_not_recorded",
  CheckoutSettleUnavailable: "checkout_settle_unavailable",
  Refund: "refund",
  Dispute: "dispute",
  ChargeRefunded: "charge_refunded",
} as const;
export type PaymentExceptionReason = ValueOf<typeof PaymentExceptionReason>;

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
