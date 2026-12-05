import type { ValueOf } from "@/lib/shared/enums";

export const QUOTE_MAX_LINES = 20;
export const QUOTE_COUNTRY_MAX = 8;
export const QUOTE_TECHNICAL_MAX_QUANTITY = 999;
export const QUOTE_DEFAULT_MAX_QUANTITY = 10;
export const QUOTE_MAX_QUANTITY = Math.min(
  QUOTE_DEFAULT_MAX_QUANTITY,
  QUOTE_TECHNICAL_MAX_QUANTITY,
);
export const QUOTE_MAX_TOTAL_CENTS = 2_147_483_647;
export const QUOTE_REGION_MAX = 80;

export const QuoteStatus = {
  Ok: "ok",
  Blocked: "blocked",
} as const;
export type QuoteStatus = ValueOf<typeof QuoteStatus>;

export const QuoteBlocker = {
  MarketNotOpen: "market_not_open",
  DestinationNotServed: "destination_not_served",
  CartEmpty: "cart_empty",
  QuantityInvalid: "cart_quantity_invalid",
  QuantityTooLarge: "cart_quantity_too_large",
  PriceUnavailable: "price_unavailable",
  PriceCurrencyMismatch: "price_currency_mismatch",
  VariantNotSellable: "variant_not_sellable",
  CostUnknown: "cost_unknown",
  CostCurrencyMismatch: "cost_currency_mismatch",
  QuoteSandbox: "quote_sandbox",
  QuoteManual: "quote_manual",
  QuoteStale: "quote_stale",
  ShippingRateMissing: "shipping_rate_missing",
  MarginUnset: "margin_unset",
  MarginImpossible: "margin_impossible",
  MarginBelowMinimum: "margin_below_minimum",
  PaymentMethodMissing: "payment_method_missing",
  PaymentFeeUnknown: "payment_fee_unknown",
  TaxNotModeled: "tax_not_modeled",
  TotalTooLarge: "total_too_large",
} as const;
export type QuoteBlocker = ValueOf<typeof QuoteBlocker>;

export const QuoteLineStatus = {
  Ok: "ok",
  NotEvaluated: "not_evaluated",
  QuantityInvalid: QuoteBlocker.QuantityInvalid,
  QuantityTooLarge: QuoteBlocker.QuantityTooLarge,
  PriceUnavailable: QuoteBlocker.PriceUnavailable,
  PriceCurrencyMismatch: QuoteBlocker.PriceCurrencyMismatch,
  VariantNotSellable: QuoteBlocker.VariantNotSellable,
  CostUnknown: QuoteBlocker.CostUnknown,
  CostCurrencyMismatch: QuoteBlocker.CostCurrencyMismatch,
  QuoteSandbox: QuoteBlocker.QuoteSandbox,
  QuoteManual: QuoteBlocker.QuoteManual,
  QuoteStale: QuoteBlocker.QuoteStale,
  ShippingRateMissing: QuoteBlocker.ShippingRateMissing,
  MarginUnset: QuoteBlocker.MarginUnset,
  MarginImpossible: QuoteBlocker.MarginImpossible,
  MarginBelowMinimum: QuoteBlocker.MarginBelowMinimum,
  PaymentMethodMissing: QuoteBlocker.PaymentMethodMissing,
  PaymentFeeUnknown: QuoteBlocker.PaymentFeeUnknown,
} as const;
export type QuoteLineStatus = ValueOf<typeof QuoteLineStatus>;

export const QuoteShippingStatus = {
  Charged: "charged",
  Included: "included",
  Unavailable: "unavailable",
} as const;
export type QuoteShippingStatus = ValueOf<typeof QuoteShippingStatus>;

export const QuoteTaxStatus = {
  NotModeled: "not_modeled",
} as const;
export type QuoteTaxStatus = ValueOf<typeof QuoteTaxStatus>;

export const PublicQuoteBlocker = {
  MarketNotOpen: QuoteBlocker.MarketNotOpen,
  DestinationNotServed: QuoteBlocker.DestinationNotServed,
  CartEmpty: QuoteBlocker.CartEmpty,
  QuantityInvalid: QuoteBlocker.QuantityInvalid,
  QuantityTooLarge: QuoteBlocker.QuantityTooLarge,
  TotalTooLarge: QuoteBlocker.TotalTooLarge,
  ItemUnavailable: "item_unavailable",
  Unavailable: "unavailable",
  CapReached: "cap_reached",
} as const;
export type PublicQuoteBlocker = ValueOf<typeof PublicQuoteBlocker>;

export const SHOP_CAP_REACHED_MESSAGE = "Estamos com muitos pedidos esta semana. Volte em breve.";

export const PublicLineStatus = {
  Ok: QuoteLineStatus.Ok,
  NotEvaluated: QuoteLineStatus.NotEvaluated,
  QuantityInvalid: QuoteBlocker.QuantityInvalid,
  QuantityTooLarge: QuoteBlocker.QuantityTooLarge,
  ItemUnavailable: PublicQuoteBlocker.ItemUnavailable,
} as const;
export type PublicLineStatus = ValueOf<typeof PublicLineStatus>;

export const QUOTE_MAX_PLACEHOLDER = "{max}";

export const publicQuoteBlockerLabels: Record<PublicQuoteBlocker, string> = {
  [PublicQuoteBlocker.MarketNotOpen]: "A loja ainda não envia para o seu país.",
  [PublicQuoteBlocker.DestinationNotServed]: "A loja ainda não envia para o seu país.",
  [PublicQuoteBlocker.CartEmpty]: "O carrinho está vazio.",
  [PublicQuoteBlocker.QuantityInvalid]: "Indique uma quantidade inteira maior que zero.",
  [PublicQuoteBlocker.QuantityTooLarge]: `Máximo de ${QUOTE_MAX_PLACEHOLDER} unidades por item.`,
  [PublicQuoteBlocker.TotalTooLarge]: "O total do pedido ultrapassa o limite permitido.",
  [PublicQuoteBlocker.ItemUnavailable]: "Este item não está disponível no momento.",
  [PublicQuoteBlocker.Unavailable]: "Indisponível no momento. Tente novamente mais tarde.",
  [PublicQuoteBlocker.CapReached]: SHOP_CAP_REACHED_MESSAGE,
};

export function publicBlockerMessage(code: PublicQuoteBlocker, maxQuantity: number): string {
  return publicQuoteBlockerLabels[code].replace(QUOTE_MAX_PLACEHOLDER, String(maxQuantity));
}

export type QuoteLine = {
  variantId: string;
  quantity: number | null;
  unitPriceCents: number | null;
  lineTotalCents: number | null;
  status: QuoteLineStatus;
};

export type Quote = {
  status: QuoteStatus;
  blockers: QuoteBlocker[];
  maxQuantityPerItem: number;
  currency: string | null;
  lines: QuoteLine[];
  subtotalCents: number | null;
  shippingStatus: QuoteShippingStatus;
  shippingCents: number | null;
  tax: { status: QuoteTaxStatus; cents: null };
  totalCents: number | null;
  paymentMethods: string[];
  quotedAt: string;
};

export type PublicQuoteLine = {
  variantId: string;
  quantity: number | null;
  unitPriceCents: number | null;
  lineTotalCents: number | null;
  status: PublicLineStatus;
};

export type PublicQuote = {
  status: QuoteStatus;
  blockers: PublicQuoteBlocker[];
  maxQuantityPerItem: number;
  currency: string | null;
  lines: PublicQuoteLine[];
  subtotalCents: number | null;
  shippingStatus: QuoteShippingStatus;
  shippingCents: number | null;
  tax: { status: QuoteTaxStatus; cents: null };
  totalCents: number | null;
  paymentMethods: string[];
  quotedAt: string;
};
