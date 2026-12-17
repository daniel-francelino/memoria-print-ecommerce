import type { ValueOf } from "@/lib/shared/enums";

export const GatewayProvider = { Stripe: "stripe" } as const;
export type GatewayProvider = ValueOf<typeof GatewayProvider>;

export type CurrencyCode = string;

export type Money = {
  amountCents: number;
  currency: CurrencyCode;
};

export const GatewayReferenceKind = { Checkout: "checkout", Receivable: "receivable" } as const;
export type GatewayReferenceKind = ValueOf<typeof GatewayReferenceKind>;

export type GatewayReference = {
  kind: GatewayReferenceKind;
  id: string;
};

export type CheckoutLine = {
  name: string;
  unitAmountCents: number;
  quantity: number;
};

export type CreateSessionInput = {
  reference: GatewayReference;
  idempotencyKey: string;
  currency: CurrencyCode;
  lines: CheckoutLine[];
  shipping: { name: string; amountCents: number } | null;
  customerEmail: string | null;
  allowedMethods: string[];
  locale: string | null;
  expiresAt: Date;
  checkoutId?: string;
  successUrl: string;
  cancelUrl: string;
};

export const SessionStatus = { Open: "open", Complete: "complete", Expired: "expired" } as const;
export type SessionStatus = ValueOf<typeof SessionStatus>;

export const SessionPaymentStatus = {
  Paid: "paid",
  Unpaid: "unpaid",
  NoPaymentRequired: "no_payment_required",
} as const;
export type SessionPaymentStatus = ValueOf<typeof SessionPaymentStatus>;

export type GatewaySession = {
  externalId: string;
  url: string;
  expiresAt: Date | null;
  status: SessionStatus;
};

export type GatewaySessionState = {
  externalId: string;
  status: SessionStatus;
  paymentStatus: SessionPaymentStatus;
  money: Money | null;
  reference: GatewayReference | null;
  paymentId: string | null;
  paymentMethodTypes: string[] | null;
  livemode: boolean;
};

export type RefundInput = {
  paymentId: string;
  money: Money;
  idempotencyKey: string;
  refundRowId: string;
  reference: GatewayReference | null;
};

export type FindRefundInput = {
  paymentId: string;
  refundRowId: string;
};

export const RefundStatus = {
  Pending: "pending",
  RequiresAction: "requires_action",
  Succeeded: "succeeded",
  Failed: "failed",
  Canceled: "canceled",
} as const;
export type RefundStatus = ValueOf<typeof RefundStatus>;

export type GatewayRefund = {
  externalId: string;
  status: RefundStatus;
  money: Money;
  paymentId: string | null;
};

export const GatewayEventKind = {
  PaymentSucceeded: "payment.succeeded",
  PaymentProcessing: "payment.processing",
  PaymentFailed: "payment.failed",
  PaymentAttemptFailed: "payment.attempt_failed",
  SessionExpired: "session.expired",
  RefundUpdated: "refund.updated",
  ChargeRefunded: "charge.refunded",
  DisputeOpened: "dispute.opened",
  DisputeUpdated: "dispute.updated",
  DisputeClosed: "dispute.closed",
  Ignored: "ignored",
} as const;
export type GatewayEventKind = ValueOf<typeof GatewayEventKind>;

export const GatewayIgnoreReason = {
  UnknownType: "unknown_type",
  Unmappable: "unmappable",
  LivemodeMismatch: "livemode_mismatch",
} as const;
export type GatewayIgnoreReason = ValueOf<typeof GatewayIgnoreReason>;

export const GatewayPaymentMethod = {
  Card: "card",
  Mbway: "mbway",
  Transfer: "transfer",
  Other: "other",
} as const;
export type GatewayPaymentMethod = ValueOf<typeof GatewayPaymentMethod>;

export type GatewayEventRefs = {
  sessionId?: string;
  paymentId?: string;
  chargeId?: string;
  refundId?: string;
  refundRowId?: string;
  disputeId?: string;
  reference?: GatewayReference;
};

export type GatewayDisputeFacts = {
  reason?: string;
  evidenceDueAt?: string;
};

export type NormalizedGatewayEvent = {
  provider: GatewayProvider;
  eventId: string;
  type: string;
  apiVersion: string | null;
  livemode: boolean;
  occurredAt: Date;
  kind: GatewayEventKind;
  reason?: GatewayIgnoreReason;
  refs: GatewayEventRefs;
  money?: Money;
  refundedTotalCents?: number;
  currency?: CurrencyCode;
  paymentStatus?: SessionPaymentStatus;
  objectStatus?: string;
  dispute?: GatewayDisputeFacts;
  method?: GatewayPaymentMethod;
  methodDetail?: Record<string, string>;
  raw: unknown;
};

export const WEBHOOK_DEFAULT_TOLERANCE_SECONDS = 300;
