import { OrderStatus } from "@/lib/erp/orders/types";

export const AWAITING_PAGE_SIZE = 10;
export const AWAITING_REVIEW_LIMIT = 50;
export const AWAITING_REASON_MIN = 3;
export const AWAITING_REASON_MAX = 300;

export const AwaitingTab = {
  All: "all",
  Awaiting: OrderStatus.AwaitingPayment,
  Expired: OrderStatus.Expired,
  Failed: OrderStatus.Failed,
} as const;
export type AwaitingTab = (typeof AwaitingTab)[keyof typeof AwaitingTab];

export const awaitingTabs: { value: AwaitingTab; label: string }[] = [
  { value: AwaitingTab.All, label: "Todas" },
  { value: AwaitingTab.Awaiting, label: "Aguardando" },
  { value: AwaitingTab.Expired, label: "Expiradas" },
  { value: AwaitingTab.Failed, label: "Falharam" },
];

export const ReviewKind = {
  LatePayment: "late_payment",
  AmountMismatch: "amount_mismatch",
  CurrencyMismatch: "currency_mismatch",
  SettleFailed: "settle_failed",
} as const;
export type ReviewKind = (typeof ReviewKind)[keyof typeof ReviewKind];

export const reviewKindLabels: Record<ReviewKind, string> = {
  [ReviewKind.LatePayment]: "Pagamento após expiração",
  [ReviewKind.AmountMismatch]: "Valor diferente do total",
  [ReviewKind.CurrencyMismatch]: "Moeda diferente da encomenda",
  [ReviewKind.SettleFailed]: "Falha ao confirmar a encomenda",
};

export type AwaitingOrder = {
  id: string;
  publicCode: string;
  number: string | null;
  status: OrderStatus;
  createdAt: string;
  expiresAt: string | null;
  marketName: string | null;
  totalCents: number;
  currency: string;
};

export type AwaitingReview = {
  exceptionId: string;
  kind: ReviewKind;
  checkoutId: string;
  orderId: string;
  orderCode: string;
  orderNumber: string | null;
  orderStatus: OrderStatus;
  buyerName: string | null;
  buyerEmail: string | null;
  totalCents: number;
  currency: string;
  receivedCents: number | null;
  checkoutState: string;
  openedAt: string;
};

export type AwaitingResolution = {
  orderCode: string;
  closed: boolean;
  receivedCents: number | null;
};
