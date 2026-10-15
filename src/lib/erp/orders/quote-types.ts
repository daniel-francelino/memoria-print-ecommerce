import type { DeliveryMethod } from "@/lib/erp/orders/types";

/** The draft as it was when the quote was sent. */
export type QuoteSnapshot = {
  lines: {
    lineNo: number;
    name: string;
    description: string;
    quantity: number;
    unitPriceCents: number;
    discountCents: number;
    totalCents: number;
  }[];
  totalCents: number;
  depositCents: number;
  dueDate: string | null;
  paymentTerms: "on_delivery" | "deferred" | null;
  deliveryMethod: DeliveryMethod;
};

export const QuoteStatus = {
  Sent: "sent",
  Accepted: "accepted",
  AdjustmentsRequested: "adjustments_requested",
  Superseded: "superseded",
  Expired: "expired",
} as const;
export type QuoteStatus = (typeof QuoteStatus)[keyof typeof QuoteStatus];

export const quoteStatusLabels: Record<QuoteStatus, string> = {
  [QuoteStatus.Sent]: "Enviado",
  [QuoteStatus.Accepted]: "Aceito",
  [QuoteStatus.AdjustmentsRequested]: "Ajustes pedidos",
  [QuoteStatus.Superseded]: "Substituído",
  [QuoteStatus.Expired]: "Vencido",
};

/** Days a quote stays open for an answer unless the team chooses otherwise. */
export const QUOTE_DEFAULT_DAYS = 7;

export type QuoteResponse = {
  kind: "accepted" | "adjustments";
  name: string;
  message: string | null;
  at: string;
};

/** A version of the quote as the team sees it. */
export type OrderQuote = {
  id: string;
  version: number;
  status: QuoteStatus;
  validUntil: string;
  sentAt: string;
  paymentNotes: string | null;
  snapshot: QuoteSnapshot;
  response: QuoteResponse | null;
};

/** The quote the customer sees: the current version, with `open` false once the order moved on. */
export type PortalQuote = {
  id: string;
  version: number;
  status: QuoteStatus;
  validUntil: string;
  sentAt: string;
  paymentNotes: string | null;
  snapshot: QuoteSnapshot;
  open: boolean;
  response: QuoteResponse | null;
};

export type PortalQuoteResult =
  { state: "ok"; quote: PortalQuote | null } | { state: "unavailable" };

export type PortalQuoteAnswer = {
  state:
    | "ok"
    | "unavailable"
    | "quote_expired"
    | "superseded"
    | "already_answered"
    | "invalid"
    | "name_required";
};

/** What to tell the customer when the answer was not taken. */
export const portalQuoteFailure: Record<Exclude<PortalQuoteAnswer["state"], "ok">, string> = {
  unavailable: "Não foi possível registrar a resposta. Fale com a gente por WhatsApp.",
  quote_expired: "Este orçamento venceu. Fale com a gente para receber um novo.",
  superseded: "Este orçamento foi atualizado. Recarregue a página para ver a versão atual.",
  already_answered: "Este orçamento já foi respondido.",
  invalid: "Conte o que você gostaria de ajustar, em até 2.000 caracteres.",
  name_required: "Conte como podemos te chamar.",
};
