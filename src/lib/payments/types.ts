export type PaymentMethod = "cash" | "mbway" | "transfer" | "card" | "other";
export const paymentMethodLabels: Record<PaymentMethod, string> = {
  cash: "Numerário",
  mbway: "MB Way",
  transfer: "Transferência",
  card: "Cartão",
  other: "Outro",
};

export type ReceivableStatus = "pending" | "partial" | "paid" | "no_amount" | "refund_pending";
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

export type PaymentKind = "receipt" | "refund" | "reversal";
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
