import { OrderStatus } from "@/lib/erp/orders/types";

export const AWAITING_PAGE_SIZE = 10;
export const AWAITING_REVIEW_LIMIT = 50;
export const AWAITING_REASON_MIN = 3;
export const AWAITING_REASON_MAX = 300;

export type AwaitingTab = "all" | "awaiting_payment" | "expired" | "failed";

export const awaitingTabs: { value: AwaitingTab; label: string }[] = [
  { value: "all", label: "Todas" },
  { value: OrderStatus.AwaitingPayment, label: "Aguardando" },
  { value: OrderStatus.Expired, label: "Expiradas" },
  { value: OrderStatus.Failed, label: "Falharam" },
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
