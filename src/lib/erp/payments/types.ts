import type { ValueOf } from "@/lib/shared/enums";
import { GatewayEventState, PaymentRefundState } from "@/lib/shared/payments/records";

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
  currency: string;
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
  currency: string;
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

export const GatewayIndicator = {
  Idle: "idle",
  Awaiting: "awaiting",
  Exception: "exception",
  Refunding: "refunding",
  Disputed: "disputed",
} as const;
export type GatewayIndicator = ValueOf<typeof GatewayIndicator>;
export const gatewayIndicatorLabels: Record<GatewayIndicator, string> = {
  [GatewayIndicator.Idle]: "Sem movimento no gateway",
  [GatewayIndicator.Awaiting]: "Aguardando o pagamento",
  [GatewayIndicator.Exception]: "Exceção de dinheiro em aberto",
  [GatewayIndicator.Refunding]: "Reembolsando",
  [GatewayIndicator.Disputed]: "Em disputa",
};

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
export const paymentSessionStateLabels: Record<PaymentSessionState, string> = {
  [PaymentSessionState.Created]: "Link em preparo",
  [PaymentSessionState.Open]: "Link aberto",
  [PaymentSessionState.Processing]: "Pagamento em processamento",
  [PaymentSessionState.Succeeded]: "Pago",
  [PaymentSessionState.Failed]: "Falhou",
  [PaymentSessionState.Expired]: "Expirado",
  [PaymentSessionState.Canceled]: "Cancelado",
};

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
export const paymentExceptionKindLabels: Record<PaymentExceptionKind, string> = {
  [PaymentExceptionKind.AmountMismatch]: "Valor diferente do combinado",
  [PaymentExceptionKind.CurrencyMismatch]: "Moeda diferente da combinada",
  [PaymentExceptionKind.OrphanPayment]: "Pagamento sem conta ligada",
  [PaymentExceptionKind.LatePayment]: "Pagamento fora do prazo",
  [PaymentExceptionKind.SettleFailed]: "Pagamento recebido, mas não registrado",
  [PaymentExceptionKind.RefundWithoutPayment]: "Reembolso sem pagamento correspondente",
  [PaymentExceptionKind.DuplicateCharge]: "Cobrança em duplicado",
  [PaymentExceptionKind.UnknownEvent]: "Evento do gateway não reconhecido",
  [PaymentExceptionKind.DisputeOpen]: "Disputa aberta",
  [PaymentExceptionKind.DisputeLost]: "Disputa perdida",
};

export const PaymentExceptionReason = {
  ExternalRefund: "external_refund",
  ExternalRefundTotal: "external_refund_total",
  ChargeRefunded: "charge_refunded",
  ChargeRefundedBelowLedger: "charge_refunded_below_ledger",
  ChargeRefundedUnmappable: "charge_refunded_unmappable",
  CheckoutSettleUnavailable: "checkout_settle_unavailable",
  DisputeExposureExceedsPayment: "dispute_exposure_exceeds_payment",
  DisputePaymentMismatch: "dispute_payment_mismatch",
  DisputeUnmappable: "dispute_unmappable",
  EventExhausted: "event_exhausted",
  GatewayPaidNotRecorded: "gateway_paid_not_recorded",
  LedgerRejected: "ledger_rejected",
  LivemodeMismatch: "livemode_mismatch",
  OtherSessionProcessing: "other_session_processing",
  ProcessingStale: "processing_stale",
  ReceiptMissing: "receipt_missing",
  RefundExternalIdMismatch: "refund_external_id_mismatch",
  RefundFailedAfterSuccess: "refund_failed_after_success",
  RefundUnmappable: "refund_unmappable",
  RefundLookupFailed: "refund_lookup_failed",
} as const;
export type PaymentExceptionReason = ValueOf<typeof PaymentExceptionReason>;
export const paymentExceptionReasonLabels: Record<PaymentExceptionReason, string> = {
  [PaymentExceptionReason.ExternalRefund]: "Reembolso feito fora do app",
  [PaymentExceptionReason.ExternalRefundTotal]: "Reembolso total feito fora do app",
  [PaymentExceptionReason.ChargeRefunded]: "Cobrança reembolsada no gateway",
  [PaymentExceptionReason.ChargeRefundedBelowLedger]: "Reembolso do gateway abaixo do registrado",
  [PaymentExceptionReason.ChargeRefundedUnmappable]: "Reembolso sem pagamento identificável",
  [PaymentExceptionReason.CheckoutSettleUnavailable]: "Pagamento do checkout ainda não registrável",
  [PaymentExceptionReason.DisputeExposureExceedsPayment]: "Disputas e reembolsos acima do pago",
  [PaymentExceptionReason.DisputePaymentMismatch]: "Disputa não corresponde ao pagamento",
  [PaymentExceptionReason.DisputeUnmappable]: "Disputa sem pagamento identificável",
  [PaymentExceptionReason.EventExhausted]: "Evento sem sucesso após várias tentativas",
  [PaymentExceptionReason.GatewayPaidNotRecorded]: "Pago no gateway e sem registro no sistema",
  [PaymentExceptionReason.LedgerRejected]: "Registro do pagamento recusado",
  [PaymentExceptionReason.LivemodeMismatch]: "Evento de outro ambiente do gateway",
  [PaymentExceptionReason.OtherSessionProcessing]: "Outro link está em processamento",
  [PaymentExceptionReason.ProcessingStale]: "Pagamento preso em processamento",
  [PaymentExceptionReason.ReceiptMissing]: "Recibo do pagamento ausente",
  [PaymentExceptionReason.RefundExternalIdMismatch]: "Referência do reembolso divergente",
  [PaymentExceptionReason.RefundFailedAfterSuccess]: "Reembolso falhou depois de confirmado",
  [PaymentExceptionReason.RefundUnmappable]: "Reembolso sem pagamento identificável",
  [PaymentExceptionReason.RefundLookupFailed]: "Reembolso sem resposta do gateway, não conferido",
};

export const RefundBlock = { Dispute: "dispute", Exception: "exception" } as const;
export type RefundBlock = ValueOf<typeof RefundBlock>;
export const refundBlockLabels: Record<RefundBlock, string> = {
  [RefundBlock.Dispute]:
    "Há uma disputa aberta ou perdida neste pagamento: o reembolso fica bloqueado até a decisão.",
  [RefundBlock.Exception]:
    "Há uma exceção de pagamento em aberto neste recebível. Resolva-a antes de reembolsar.",
};

export const refundStateLabels: Record<PaymentRefundState, string> = {
  [PaymentRefundState.Requested]: "Em verificação",
  [PaymentRefundState.Pending]: "Em andamento no gateway",
  [PaymentRefundState.Succeeded]: "Devolvido",
  [PaymentRefundState.Failed]: "Não concluído",
  [PaymentRefundState.Canceled]: "Cancelado",
};

export type GatewayRefundableRow = {
  paymentId: string;
  method: string;
  currency: string;
  amountCents: number;
  refundedCents: number;
  openCents: number;
  refundableCents: number;
  blocked: RefundBlock | null;
};

export type GatewayRefundRow = {
  id: string;
  state: PaymentRefundState;
  amountCents: number;
  currency: string;
  reason: string;
  originalPaymentId: string;
  createdAt: string;
};

export type GatewayIndicatorRow = {
  receivableId: string;
  indicator: GatewayIndicator;
  sessionState: PaymentSessionState | null;
  sessionProvider: string | null;
  sessionAmountCents: number | null;
  sessionCurrency: string | null;
  sessionExpiresAt: string | null;
  openExceptions: number;
  openRefunds: number;
  openRefundCents: number;
  openDisputes: number;
  lostDisputes: number;
};

export type PaymentExceptionRow = {
  id: string;
  kind: PaymentExceptionKind;
  reason: PaymentExceptionReason | null;
  receivableId: string | null;
  orderNumber: string | null;
  saleNumber: string | null;
  customerName: string | null;
  createdAt: string;
};

export const gatewayEventStateLabels: Record<GatewayEventState, string> = {
  [GatewayEventState.Received]: "Recebido",
  [GatewayEventState.Processing]: "Em processamento",
  [GatewayEventState.Processed]: "Processado",
  [GatewayEventState.Ignored]: "Ignorado",
  [GatewayEventState.Failed]: "Com falha",
};

export type GatewayEventRow = {
  id: string;
  provider: string;
  eventId: string;
  type: string;
  livemode: boolean;
  state: GatewayEventState;
  attempts: number;
  nextAttemptAt: string | null;
  errorLabel: string | null;
  receivedAt: string;
  processedAt: string | null;
  sessionId: string | null;
  paymentId: string | null;
};
