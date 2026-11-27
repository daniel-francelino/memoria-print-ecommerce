import type { ValueOf } from "@/lib/shared/enums";

export const MarketState = {
  Closed: "closed",
  Waitlist: "waitlist",
  Pilot: "pilot",
  Open: "open",
  Paused: "paused",
} as const;
export type MarketState = ValueOf<typeof MarketState>;

export const marketStateLabels: Record<MarketState, string> = {
  [MarketState.Closed]: "Fechado",
  [MarketState.Waitlist]: "Lista de espera",
  [MarketState.Pilot]: "Piloto",
  [MarketState.Open]: "Aberto",
  [MarketState.Paused]: "Pausado",
};

export const SELLING_MARKET_STATES: readonly MarketState[] = [MarketState.Pilot, MarketState.Open];

export const CriterionStatus = {
  Pending: "pending",
  Met: "met",
  NotApplicable: "not_applicable",
} as const;
export type CriterionStatus = ValueOf<typeof CriterionStatus>;

export const criterionStatusLabels: Record<CriterionStatus, string> = {
  [CriterionStatus.Pending]: "Pendente",
  [CriterionStatus.Met]: "Cumprido",
  [CriterionStatus.NotApplicable]: "Não se aplica",
};

export const CRITERION_CODES = [
  "E1",
  "E2",
  "E3",
  "E4",
  "E5",
  "E6",
  "E7",
  "E8",
  "E9",
  "E10",
  "E11",
] as const;
export type CriterionCode = (typeof CRITERION_CODES)[number];

export const CRITERION_NOT_APPLICABLE_CODES: readonly CriterionCode[] = ["E11"];

export const criterionCodeLabels: Record<CriterionCode, string> = {
  E1: "Produção e entrega pela Gelato no país",
  E2: "Custo e prazo cotados para o destino",
  E3: "Preço e margem mínima validados",
  E4: "Moeda e arredondamento aprovados",
  E5: "Impostos e obrigações fiscais resolvidos",
  E6: "Textos legais e idioma publicados",
  E7: "Métodos de pagamento testados",
  E8: "Política de devolução e reimpressão",
  E9: "Suporte no idioma e no fuso do mercado",
  E10: "Entrega e alfândega previstas",
  E11: "SEO por idioma pronto",
};

export const TaxMode = {
  Inclusive: "inclusive",
  Exclusive: "exclusive",
  NotCollected: "not_collected",
} as const;
export type TaxMode = ValueOf<typeof TaxMode>;

export const taxModeLabels: Record<TaxMode, string> = {
  [TaxMode.Inclusive]: "Imposto incluído no preço",
  [TaxMode.Exclusive]: "Imposto somado ao preço",
  [TaxMode.NotCollected]: "Imposto não cobrado",
};

export const DutyMode = {
  Ddp: "ddp",
  Dap: "dap",
  NotApplicable: "not_applicable",
} as const;
export type DutyMode = ValueOf<typeof DutyMode>;

export const dutyModeLabels: Record<DutyMode, string> = {
  [DutyMode.Ddp]: "Direitos pagos pela loja (DDP)",
  [DutyMode.Dap]: "Direitos pagos pelo cliente (DAP)",
  [DutyMode.NotApplicable]: "Não se aplica",
};

export const ShippingMode = {
  Quoted: "quoted",
  FlatZone: "flat_zone",
} as const;
export type ShippingMode = ValueOf<typeof ShippingMode>;

export const shippingModeLabels: Record<ShippingMode, string> = {
  [ShippingMode.Quoted]: "Frete cotado",
  [ShippingMode.FlatZone]: "Frete fixo por zona",
};

export const MarginKind = {
  PercentBps: "percent_bps",
  AbsoluteCents: "absolute_cents",
} as const;
export type MarginKind = ValueOf<typeof MarginKind>;

export const marginKindLabels: Record<MarginKind, string> = {
  [MarginKind.PercentBps]: "Porcentagem",
  [MarginKind.AbsoluteCents]: "Valor fixo",
};

export const MARKET_REASON_MAX = 300;
export const CRITERION_EVIDENCE_MAX = 2000;
