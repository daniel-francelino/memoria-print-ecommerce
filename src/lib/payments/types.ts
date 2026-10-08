import type { ValueOf } from "@/lib/enums";

export const PaymentMethod = {
  Cash: "cash",
  Mbway: "mbway",
  Transfer: "transfer",
  Card: "card",
  Other: "other",
} as const;
export type PaymentMethod = ValueOf<typeof PaymentMethod>;
export const paymentMethodLabels: Record<PaymentMethod, string> = {
  cash: "Numerário",
  mbway: "MB Way",
  transfer: "Transferência",
  card: "Cartão",
  other: "Outro",
};

export const ReceivableStatus = {
  Pending: "pending",
  Partial: "partial",
  Paid: "paid",
  NoAmount: "no_amount",
  RefundPending: "refund_pending",
} as const;
export type ReceivableStatus = ValueOf<typeof ReceivableStatus>;
export const receivableStatusLabels: Record<ReceivableStatus, string> = {
  pending: "Pendente",
  partial: "Parcial",
  paid: "Pago",
  no_amount: "Sem valor a receber",
  refund_pending: "Reembolso pendente",
};

export type Receivable = {
  id: string;
  orderId: string | null;
  orderNumber: string | null;
  saleId: string | null;
  saleNumber: string | null;
  customerName: string | null;
  dueCents: number;
  receivedCents: number;
  toCollectCents: number;
  toRefundCents: number;
  status: ReceivableStatus;
  overdue: boolean;
  nextDueDate: string | null;
};

export type Installment = {
  id: string;
  label: "deposit" | "remainder" | "other";
  amountCents: number;
  paidCents: number;
  dueDate: string;
};
export const installmentLabels: Record<Installment["label"], string> = {
  deposit: "Sinal",
  remainder: "Restante",
  other: "Prestação",
};

export const PaymentKind = {
  Receipt: "receipt",
  Refund: "refund",
  Reversal: "reversal",
} as const;
export type PaymentKind = ValueOf<typeof PaymentKind>;
export const paymentKindLabels: Record<PaymentKind, string> = {
  receipt: "Recebimento",
  refund: "Reembolso",
  reversal: "Estorno",
};

export type PaymentMovement = {
  id: string;
  receivableId: string;
  kind: PaymentKind;
  method: PaymentMethod;
  amountCents: number;
  effectCents: number;
  effectiveDate: string;
  tenderedCents: number | null;
  reference: string | null;
  reason: string | null;
  originalId: string | null;
  /** The movement was undone by a later reversal. */
  reversed: boolean;
  recordedAt: string;
};

export type ReceivableDetail = Receivable & {
  installments: Installment[];
  movements: PaymentMovement[];
};
