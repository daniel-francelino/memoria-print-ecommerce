import { z } from "zod";
import type { ValueOf } from "@/lib/shared/enums";

export const PodSendStatus = {
  Claimed: "claimed",
  Resume: "resume",
  InProgress: "in_progress",
  Blocked: "blocked",
} as const;
export type PodSendStatus = ValueOf<typeof PodSendStatus>;

export const PodSendOutcomeKind = {
  Sent: "sent",
  Blocked: "blocked",
  InProgress: "in_progress",
  Failed: "failed",
  Unconfirmed: "unconfirmed",
} as const;
export type PodSendOutcomeKind = ValueOf<typeof PodSendOutcomeKind>;

export const PodSendRecordOutcome = {
  Submitted: "submitted",
  Failed: "failed",
  Unknown: "unknown",
  Calling: "calling",
  Retry: "retry",
  Miss: "miss",
} as const;
export type PodSendRecordOutcome = ValueOf<typeof PodSendRecordOutcome>;

export const PodSendRecordState = {
  Submitted: "submitted",
  Accepted: "accepted",
  Printed: "printed",
  Shipped: "shipped",
} as const;
export type PodSendRecordState = ValueOf<typeof PodSendRecordState>;

export const PodSendFailureKey = {
  FileUnavailable: "pod_file_unavailable",
  NotFoundAtProvider: "pod_not_found_at_provider",
  ProviderFailed: "pod_provider_failed",
  ProviderCanceled: "pod_provider_canceled",
  RecipientInvalid: "pod_recipient_invalid",
  InputInvalid: "pod_input_invalid",
} as const;
export type PodSendFailureKey = ValueOf<typeof PodSendFailureKey>;

export const POD_SEND_REASON_MIN = 3;
export const POD_SEND_REASON_MAX = 300;
export const PodResendSearch = {
  None: "none",
} as const;

export const POD_PRINT_FILE_TYPE = "default";
export const POD_PRINT_URL_SECONDS = 6 * 3600;

export const PodBlocker = {
  OrderNotFound: "order_not_found",
  ManualReasonRequired: "manual_reason_required",
  OrderNotOpen: "order_not_open",
  OrderNumberMissing: "order_number_missing",
  NoPayment: "no_payment",
  PaymentDisputed: "payment_disputed",
  RefundPending: "refund_pending",
  ReviewHold: "review_hold",
  MarketClosed: "market_closed",
  MarketPaused: "market_paused",
  AddressIncomplete: "address_incomplete",
  NoItems: "no_items",
  NoVariantLink: "no_variant_link",
  ProviderMismatch: "provider_mismatch",
  DestinationUnverified: "destination_unverified",
  PrintFileInvalid: "print_file_invalid",
  ArtNotApproved: "art_not_approved",
  InvoiceRequired: "invoice_required",
  AlreadySent: "already_sent",
  RefundExists: "refund_exists",
  DisputeLost: "dispute_lost",
  ReturnOpen: "return_open",
  ResendFound: "resend_found",
  ResendSearchFailed: "resend_search_failed",
  ResendSplitOrders: "resend_split_orders",
  ResendNotAllowed: "resend_not_allowed",
  ResendTooSoon: "resend_too_soon",
} as const;
export type PodBlocker = ValueOf<typeof PodBlocker>;

export const podBlockerLabels: Record<PodBlocker, string> = {
  [PodBlocker.OrderNotFound]: "Pedido não encontrado.",
  [PodBlocker.ManualReasonRequired]: "Informe o motivo do envio manual.",
  [PodBlocker.OrderNotOpen]: "O pedido não está em uma situação que permita produzir.",
  [PodBlocker.OrderNumberMissing]: "O pedido ainda não tem número: só é produzido depois de pago.",
  [PodBlocker.NoPayment]: "O pagamento ainda não foi confirmado por inteiro.",
  [PodBlocker.PaymentDisputed]: "Há uma disputa de pagamento em aberto.",
  [PodBlocker.RefundPending]: "Há um reembolso em andamento.",
  [PodBlocker.ReviewHold]: "Há uma exceção em aberto que precisa de revisão.",
  [PodBlocker.MarketClosed]: "O país de destino está fechado para a loja.",
  [PodBlocker.MarketPaused]: "O país de destino está em pausa: só a equipe pode enviar à mão.",
  [PodBlocker.AddressIncomplete]: "O endereço de entrega está incompleto.",
  [PodBlocker.NoItems]: "O pedido não tem itens para produzir.",
  [PodBlocker.NoVariantLink]: "Um item não tem vínculo verificado com o fornecedor.",
  [PodBlocker.ProviderMismatch]: "Os itens estão ligados a fornecedores diferentes.",
  [PodBlocker.DestinationUnverified]: "O destino ainda não foi verificado no vínculo.",
  [PodBlocker.PrintFileInvalid]: "Um item não tem arquivo de impressão pronto.",
  [PodBlocker.ArtNotApproved]: "A arte de um item ainda não foi aprovada.",
  [PodBlocker.InvoiceRequired]: "A fatura do pedido ainda não foi registrada.",
  [PodBlocker.AlreadySent]: "Este pedido já foi enviado à produção.",
  [PodBlocker.RefundExists]: "Há um reembolso neste pedido: não dá para reenviar à produção.",
  [PodBlocker.DisputeLost]:
    "Há uma disputa de pagamento perdida neste pedido: não dá para reimprimir.",
  [PodBlocker.ReturnOpen]:
    "Há uma devolução em andamento neste pedido: encerre-a antes de reimprimir.",
  [PodBlocker.ResendFound]:
    "A Gelato já tem este pedido. Não reenvie: concilie à mão no portal da Gelato e registre o que encontrar.",
  [PodBlocker.ResendSearchFailed]:
    "Não foi possível consultar a Gelato antes de reenviar. Nada foi enviado; tente de novo mais tarde.",
  [PodBlocker.ResendSplitOrders]:
    "A Gelato tem mais de um pedido com esta referência. Não reenvie: concilie à mão no portal da Gelato e registre o que encontrar.",
  [PodBlocker.ResendTooSoon]:
    "O envio falhou há pouco. Espere 15 minutos antes de reenviar: a Gelato pode demorar a mostrar o pedido.",
  [PodBlocker.ResendNotAllowed]:
    "Só dá para reenviar um envio que falhou e que a Gelato não conhece.",
};

const PHONE_MAX = 40;

export const podSendShipToSchema = z.object({
  name: z.string().min(1),
  firstName: z.string().min(1).optional(),
  lastName: z.string().min(1).optional(),
  email: z.string().min(1),
  phone: z.string().max(PHONE_MAX).optional(),
  line1: z.string().min(1),
  line2: z.string().optional(),
  city: z.string().min(1),
  region: z.string().optional(),
  postalCode: z.string().min(1),
  country: z.string().regex(/^[A-Z]{2}$/),
});

const claimItemSchema = z.object({
  item_reference: z.string().min(1),
  product_uid: z.string().min(1),
  quantity: z.number().int().positive(),
  storage_key: z.string().min(1),
  mime: z.string().min(1),
});

const claimPayload = {
  pod_order_id: z.string().uuid(),
  reference_id: z.string().min(1),
  customer_reference: z.string().min(1),
  provider: z.string().min(1),
  currency: z.string().length(3),
  shipment_method: z.string().min(1),
  ship_to: podSendShipToSchema,
  version: z.number().int().positive(),
  create_called: z.boolean().optional(),
  items: z.array(claimItemSchema).min(1),
};

export const podSendClaimSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal(PodSendStatus.Claimed), ...claimPayload }),
  z.object({ status: z.literal(PodSendStatus.Resume), ...claimPayload }),
  z.object({
    status: z.literal(PodSendStatus.InProgress),
    pod_order_id: z.string().uuid(),
    reference_id: z.string().min(1),
  }),
  z.object({ status: z.literal(PodSendStatus.Blocked), blockers: z.array(z.string()) }),
]);
export type PodSendClaim = z.infer<typeof podSendClaimSchema>;
export type PodSendClaimed = Extract<
  PodSendClaim,
  { status: typeof PodSendStatus.Claimed | typeof PodSendStatus.Resume }
>;

export const podSendRecordSchema = z.object({
  status: z.string().min(1),
  version: z.number().int().positive(),
  replay: z.boolean(),
  late: z.boolean().optional(),
});
export type PodSendRecorded = z.infer<typeof podSendRecordSchema>;

export type PodSendOutcome =
  | { kind: typeof PodSendOutcomeKind.Sent; referenceId: string; externalId: string }
  | { kind: typeof PodSendOutcomeKind.Blocked; blockers: string[] }
  | { kind: typeof PodSendOutcomeKind.InProgress; referenceId: string }
  | {
      kind: typeof PodSendOutcomeKind.Failed;
      referenceId: string;
      errorKey: string;
      retryable?: boolean;
    }
  | { kind: typeof PodSendOutcomeKind.Unconfirmed; referenceId: string };
