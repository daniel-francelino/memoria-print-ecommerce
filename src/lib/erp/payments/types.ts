import type { ValueOf } from "@/lib/shared/enums";

export const PaymentMethod = {
  Cash: "cash",
  Mbway: "mbway",
  Transfer: "transfer",
  Card: "card",
  Other: "other",
} as const;
export type PaymentMethod = ValueOf<typeof PaymentMethod>;
export const paymentMethodLabels: Record<PaymentMethod, string> = {
  [PaymentMethod.Cash]: "Dinheiro",
  [PaymentMethod.Mbway]: "MB Way",
  [PaymentMethod.Transfer]: "Transferência",
  [PaymentMethod.Card]: "Cartão",
  [PaymentMethod.Other]: "Outro",
};

export const PaymentSource = {
  Manual: "manual",
  Gateway: "gateway",
} as const;
export type PaymentSource = ValueOf<typeof PaymentSource>;

export const ReceivableStatus = {
  Pending: "pending",
  Partial: "partial",
  Paid: "paid",
  NoAmount: "no_amount",
  RefundPending: "refund_pending",
} as const;
export type ReceivableStatus = ValueOf<typeof ReceivableStatus>;
export const receivableStatusLabels: Record<ReceivableStatus, string> = {
  [ReceivableStatus.Pending]: "Pendente",
  [ReceivableStatus.Partial]: "Parcial",
  [ReceivableStatus.Paid]: "Pago",
  [ReceivableStatus.NoAmount]: "Sem valor a receber",
  [ReceivableStatus.RefundPending]: "Reembolso pendente",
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
  [PaymentKind.Receipt]: "Recebimento",
  [PaymentKind.Refund]: "Reembolso",
  [PaymentKind.Reversal]: "Estorno",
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
  reversed: boolean;
  recordedAt: string;
};

export type ReceivableDetail = Receivable & {
  installments: Installment[];
  movements: PaymentMovement[];
};
