import type { ValueOf } from "@/lib/shared/enums";

export const PriceState = {
  Draft: "draft",
  Active: "active",
  Retired: "retired",
} as const;
export type PriceState = ValueOf<typeof PriceState>;

export const priceStateLabels: Record<PriceState, string> = {
  [PriceState.Draft]: "Rascunho",
  [PriceState.Active]: "Ativo",
  [PriceState.Retired]: "Retirado",
};

export const PriceEvent = {
  Set: "set",
  Activate: "activate",
  Retire: "retire",
} as const;
export type PriceEvent = ValueOf<typeof PriceEvent>;

export const priceEventLabels: Record<PriceEvent, string> = {
  [PriceEvent.Set]: "Preço registrado",
  [PriceEvent.Activate]: "Preço ativado",
  [PriceEvent.Retire]: "Preço retirado",
};

export const ShippingRateMode = {
  Quoted: "quoted",
  Fixed: "fixed",
} as const;
export type ShippingRateMode = ValueOf<typeof ShippingRateMode>;

export const shippingRateModeLabels: Record<ShippingRateMode, string> = {
  [ShippingRateMode.Quoted]: "Cotado",
  [ShippingRateMode.Fixed]: "Fixo",
};

export const TaxRuleKind = {
  Vat: "vat",
  SalesTax: "sales_tax",
  Gst: "gst",
  CustomsDuty: "customs_duty",
  Other: "other",
} as const;
export type TaxRuleKind = ValueOf<typeof TaxRuleKind>;

export const taxRuleKindLabels: Record<TaxRuleKind, string> = {
  [TaxRuleKind.Vat]: "IVA",
  [TaxRuleKind.SalesTax]: "Imposto sobre vendas",
  [TaxRuleKind.Gst]: "GST",
  [TaxRuleKind.CustomsDuty]: "Direitos aduaneiros",
  [TaxRuleKind.Other]: "Outro",
};

export const TaxRuleDutyMode = {
  Dap: "dap",
  NotApplicable: "not_applicable",
} as const;
export type TaxRuleDutyMode = ValueOf<typeof TaxRuleDutyMode>;

export const PaymentMethodKind = {
  Card: "card",
  Wallet: "wallet",
  BankTransfer: "bank_transfer",
  Local: "local",
} as const;
export type PaymentMethodKind = ValueOf<typeof PaymentMethodKind>;

export const paymentMethodKindLabels: Record<PaymentMethodKind, string> = {
  [PaymentMethodKind.Card]: "Cartão",
  [PaymentMethodKind.Wallet]: "Carteira digital",
  [PaymentMethodKind.BankTransfer]: "Transferência",
  [PaymentMethodKind.Local]: "Método local",
};

export const PaymentMethodCode = {
  Card: "card",
  ApplePay: "apple_pay",
  GooglePay: "google_pay",
  MbWay: "mb_way",
  Multibanco: "multibanco",
} as const;
export type PaymentMethodCode = ValueOf<typeof PaymentMethodCode>;

export const paymentMethodLabels: Record<PaymentMethodCode, string> = {
  [PaymentMethodCode.Card]: "Cartão de crédito ou débito",
  [PaymentMethodCode.ApplePay]: "Apple Pay",
  [PaymentMethodCode.GooglePay]: "Google Pay",
  [PaymentMethodCode.MbWay]: "MB WAY",
  [PaymentMethodCode.Multibanco]: "Multibanco",
};

export const PAYMENT_METHOD_COUNTRY_RULES: Readonly<Record<string, readonly string[]>> = {
  [PaymentMethodCode.MbWay]: ["PT"],
  [PaymentMethodCode.Multibanco]: ["PT"],
};

export const PAYMENT_METHOD_CURRENCY_RULES: Readonly<Record<string, readonly string[]>> = {
  [PaymentMethodCode.MbWay]: ["EUR"],
};

export const QuoteEnvironment = {
  Sandbox: "sandbox",
  Production: "production",
} as const;
export type QuoteEnvironment = ValueOf<typeof QuoteEnvironment>;

export const QuoteSource = {
  Provider: "provider",
  Manual: "manual",
} as const;
export type QuoteSource = ValueOf<typeof QuoteSource>;

export const EconomicsStatus = {
  Ok: "ok",
  BelowMinimum: "below_minimum",
  PriceUnknown: "price_unknown",
  CostUnknown: "cost_unknown",
  CurrencyMismatch: "currency_mismatch",
  QuoteSandbox: "quote_sandbox",
  QuoteManual: "quote_manual",
  QuoteStale: "quote_stale",
  ShippingUnset: "shipping_unset",
  MarginUnset: "margin_unset",
  PaymentMethodMissing: "payment_method_missing",
  FeeUnknown: "fee_unknown",
  Impossible: "impossible",
} as const;
export type EconomicsStatus = ValueOf<typeof EconomicsStatus>;

export const economicsStatusLabels: Record<EconomicsStatus, string> = {
  [EconomicsStatus.Ok]: "Margem cumprida",
  [EconomicsStatus.BelowMinimum]: "Abaixo do preço mínimo",
  [EconomicsStatus.PriceUnknown]: "Preço não definido",
  [EconomicsStatus.CostUnknown]: "Por apurar",
  [EconomicsStatus.CurrencyMismatch]: "Moeda da cotação diferente da do mercado",
  [EconomicsStatus.QuoteSandbox]: "Cotação de teste (sandbox)",
  [EconomicsStatus.QuoteManual]: "Cotação manual",
  [EconomicsStatus.QuoteStale]: "Cotação vencida",
  [EconomicsStatus.ShippingUnset]: "Frete fixo por zona sem tarifa ativa",
  [EconomicsStatus.MarginUnset]: "Margem mínima não definida",
  [EconomicsStatus.PaymentMethodMissing]: "Nenhum método de pagamento habilitado",
  [EconomicsStatus.FeeUnknown]: "Taxa do método não definida",
  [EconomicsStatus.Impossible]: "Nenhum preço cobre o custo e a margem",
};

export const PRICE_CENTS_MAX = 100_000_000;
export const SHIPPING_RATE_CENTS_MAX = 100_000_000;
export const TAX_RULE_NOTES_MAX = 1000;
export const TAX_RULE_CONFIRM_MARKER = "[confirmar]";

export const TaxStatus = {
  NotModeled: "not_modeled",
} as const;
export type TaxStatus = ValueOf<typeof TaxStatus>;
