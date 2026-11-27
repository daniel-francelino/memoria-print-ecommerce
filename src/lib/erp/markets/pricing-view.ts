import { LOCALE, centsToEurosInput, parseEurosToCents } from "@/lib/shared/format";
import { POD_COST_PENDING_LABEL } from "@/lib/erp/pod/types";
import { EconomicsStatus } from "@/lib/shared/markets/pricing-types";
import { isSellingState } from "@/lib/shared/markets/rules";
import { ShippingMode, shippingModeLabels, type MarketState } from "@/lib/shared/markets/types";
import { economicsPayloadSchema } from "./pricing-schemas";
import type { MarketEconomicsView } from "./pricing-types";

export const PRICE_NOT_SET_LABEL = "Não definido";
export const NOT_AVAILABLE_LABEL = "—";
export const TAX_NOT_MODELED_NOTE = "Imposto ainda não modelado: não entra no cálculo da margem.";
export const SELLING_PRICE_LOCKED_NOTE =
  "Em mercado piloto ou aberto não é possível trocar o preço ativo. Retire o preço e crie um novo.";

const formatters = new Map<string, Intl.NumberFormat>();

export function formatMoneyIn(cents: number, currency: string): string {
  try {
    let format = formatters.get(currency);
    if (!format) {
      format = new Intl.NumberFormat(LOCALE, { style: "currency", currency });
      formatters.set(currency, format);
    }
    return format.format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
}

export function formatCostOrPending(cents: number | null, currency: string): string {
  return cents === null ? POD_COST_PENDING_LABEL : formatMoneyIn(cents, currency);
}

export function formatOptionalMoney(cents: number | null, currency: string): string {
  return cents === null ? NOT_AVAILABLE_LABEL : formatMoneyIn(cents, currency);
}

export const economicsBlockReasons: Record<EconomicsStatus, string | null> = {
  [EconomicsStatus.Ok]: null,
  [EconomicsStatus.BelowMinimum]: null,
  [EconomicsStatus.PriceUnknown]: "Defina um preço para ver a margem deste mercado.",
  [EconomicsStatus.CostUnknown]:
    "Custo por apurar: atualize a cotação com produto e frete completos para este destino.",
  [EconomicsStatus.CurrencyMismatch]:
    "A moeda da cotação de custo é diferente da moeda do mercado.",
  [EconomicsStatus.QuoteSandbox]:
    "A cotação é de teste (sandbox) e não vale para ativar preço neste mercado.",
  [EconomicsStatus.QuoteManual]:
    "Cotação manual não serve para ativar preço: use uma cotação do fornecedor.",
  [EconomicsStatus.QuoteStale]: "A cotação de custo está vencida: atualize a cotação.",
  [EconomicsStatus.ShippingUnset]:
    "O mercado usa frete fixo por zona, mas não há tarifa fixa ativa.",
  [EconomicsStatus.MarginUnset]: "A margem mínima do mercado ainda não foi definida.",
  [EconomicsStatus.PaymentMethodMissing]:
    "O mercado não tem nenhum método de pagamento habilitado.",
  [EconomicsStatus.FeeUnknown]:
    "A taxa de um método habilitado ainda não foi definida na moeda do mercado.",
  [EconomicsStatus.Impossible]:
    "Com a margem mínima e a taxa do método, nenhum preço cobre o custo.",
};

export type EconomicsTone = "success" | "negative" | "warning" | "neutral";

export function economicsTone(status: EconomicsStatus): EconomicsTone {
  if (status === EconomicsStatus.Ok) return "success";
  if (status === EconomicsStatus.BelowMinimum || status === EconomicsStatus.Impossible) {
    return "negative";
  }
  if (status === EconomicsStatus.PriceUnknown) return "neutral";
  return "warning";
}

export function blocksActivation(status: EconomicsStatus): boolean {
  return status !== EconomicsStatus.Ok;
}

export function shortfallMessage(input: {
  shortfallCents: number;
  minPriceCents: number;
  currency: string;
}): string {
  return `Faltam ${formatMoneyIn(input.shortfallCents, input.currency)} para chegar ao preço mínimo de ${formatMoneyIn(input.minPriceCents, input.currency)}.`;
}

export function economicsHeadline(economics: MarketEconomicsView): string | null {
  if (
    economics.status === EconomicsStatus.BelowMinimum &&
    economics.shortfallCents !== null &&
    economics.minPriceCents !== null
  ) {
    return shortfallMessage({
      shortfallCents: economics.shortfallCents,
      minPriceCents: economics.minPriceCents,
      currency: economics.currency,
    });
  }
  return economicsBlockReasons[economics.status];
}

export type EconomicsRow = { label: string; value: string };

export function economicsRows(economics: MarketEconomicsView): EconomicsRow[] {
  const money = (cents: number | null) => formatOptionalMoney(cents, economics.currency);
  const shippingLabel =
    economics.shippingMode === ShippingMode.FlatZone
      ? shippingModeLabels[ShippingMode.FlatZone]
      : shippingModeLabels[ShippingMode.Quoted];
  const rows: EconomicsRow[] = [
    {
      label: "Preço",
      value:
        economics.priceCents === null
          ? PRICE_NOT_SET_LABEL
          : formatMoneyIn(economics.priceCents, economics.currency),
    },
    {
      label: "Custo do produto",
      value: formatCostOrPending(economics.productCents, economics.currency),
    },
    {
      label: "Frete (cotação)",
      value: formatCostOrPending(economics.shippingCents, economics.currency),
    },
    { label: `${shippingLabel} cobrado`, value: money(economics.shippingChargedCents) },
    {
      label: economics.feeMethod ? `Taxa do método (${economics.feeMethod})` : "Taxa do método",
      value: money(economics.feeCents),
    },
    { label: "Margem exigida", value: money(economics.marginRequiredCents) },
    { label: "Margem", value: money(economics.marginCents) },
    { label: "Preço mínimo", value: money(economics.minPriceCents) },
  ];
  if (
    economics.status === EconomicsStatus.BelowMinimum &&
    economics.shortfallCents !== null &&
    economics.shortfallCents > 0
  ) {
    rows.push({ label: "Faltam", value: money(economics.shortfallCents) });
  }
  return rows;
}

export type PriceEditPolicy = { canEditDraft: boolean; canActivate: boolean; note: string | null };

export function priceEditPolicy(state: MarketState, hasActive: boolean): PriceEditPolicy {
  if (hasActive && isSellingState(state)) {
    return { canEditDraft: false, canActivate: false, note: SELLING_PRICE_LOCKED_NOTE };
  }
  return { canEditDraft: true, canActivate: true, note: null };
}

export function parseEconomicsPayload(raw: unknown): MarketEconomicsView | null {
  const parsed = economicsPayloadSchema.safeParse(raw);
  if (!parsed.success) return null;
  const value = parsed.data;
  return {
    status: value.status,
    currency: value.currency,
    priceCents: value.price_cents,
    totalCents: value.total_cents,
    productCents: value.product_cents,
    shippingCents: value.shipping_cents,
    shippingMode: value.shipping_mode,
    shippingChargedCents: value.shipping_charged_cents,
    shippingRateCents: value.shipping_rate_cents,
    costCents: value.cost_cents,
    taxStatus: value.tax_status,
    feeCents: value.fee_cents,
    feeMethod: value.fee_method,
    marginRequiredCents: value.margin_required_cents,
    marginCents: value.margin_cents,
    minPriceCents: value.min_price_cents,
    shortfallCents: value.shortfall_cents,
    quoteEnvironment: value.quote_environment,
    quoteSource: value.quote_source,
  };
}

export const STALE_ECONOMICS_NOTE =
  "Cálculo do rascunho salvo (valor anterior). Salve para recalcular.";
export const DISCARD_DRAFT_TITLE = "Descartar rascunho?";
export const DISCARD_DRAFT_TEXT = "O valor salvo é apagado; nada muda para quem compra.";
export const RETIRE_PRICE_TITLE = "Retirar preço?";
export const RETIRE_LAST_PRICE_TEXT =
  "Este mercado ficará sem preço para esta variação e deixará de vender até um novo preço ser ativado.";

export type PriceDialogKind = "activate" | "retire" | "discard";

export type PriceDialogText = {
  title: string;
  body: string;
  confirmLabel: string;
  destructive: boolean;
};

export function priceDialogText(
  kind: PriceDialogKind,
  input: { priceCents: number; currency: string; marketName: string; marketState: MarketState },
): PriceDialogText {
  const price = formatMoneyIn(input.priceCents, input.currency);
  if (kind === "discard") {
    return {
      title: DISCARD_DRAFT_TITLE,
      body: DISCARD_DRAFT_TEXT,
      confirmLabel: "Descartar rascunho",
      destructive: true,
    };
  }
  if (kind === "activate") {
    return {
      title: "Ativar preço?",
      body: `O preço de ${price} em ${input.marketName} passa a valer se a regra de margem mínima liberar. Nenhuma venda é aberta por esta ação.`,
      confirmLabel: "Ativar preço",
      destructive: false,
    };
  }
  const effect = isSellingState(input.marketState)
    ? RETIRE_LAST_PRICE_TEXT
    : "O mercado não está vendendo; nada muda para quem compra.";
  return {
    title: RETIRE_PRICE_TITLE,
    body: `O preço de ${price} em ${input.marketName} deixa de valer. ${effect}`,
    confirmLabel: "Retirar preço",
    destructive: true,
  };
}

export function formatPriceInput(cents: number | null | undefined): string {
  return centsToEurosInput(cents);
}

export function parsePriceInput(text: string): number | null | undefined {
  return parseEurosToCents(text);
}
