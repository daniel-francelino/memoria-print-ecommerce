import { PRICE_CENTS_MAX } from "@/lib/shared/markets/pricing-types";
import {
  DriftBand,
  SuggestionStatus,
  type PriceSuggestionRow,
  type QuoteTrust,
} from "./price-suggestions-types";

export const PANEL_TITLE = "Preços por moeda";
export const PANEL_INTRO =
  "Sugestão = preço em euros × taxa de referência, arredondada para cima ao próximo preço com a terminação escolhida. Nada é guardado até carregar em Guardar rascunhos; a ativação é feita à parte, preço a preço, e passa sempre pela margem mínima.";
export const CURRENCY_LABEL = "Moeda";
export const ENDING_LABEL = "Terminação (cêntimos)";
export const ENDING_HINT = "Entre 0 e 99. Por defeito 90 (…,90).";
export const ENDING_INVALID = "Indique uma terminação entre 0 e 99.";
export const NO_CURRENCIES = "Ainda não há moedas libertadas além do euro.";
export const COLUMN_PRODUCT = "Artigo";
export const COLUMN_EUR = "Preço em euros";
export const COLUMN_CURRENT = "Atual";
export const COLUMN_SUGGESTED = "Sugestão";
export const COLUMN_AMOUNT = "Valor a guardar";
export const COLUMN_MINIMUM = "Mínimo";
export const COLUMN_STATUS = "Estado";
export const SELECT_ALL_LABEL = "Selecionar todas as linhas guardáveis";
export const SELECT_ROW_LABEL = "Selecionar linha";
export const SAVE_DRAFTS = "Guardar rascunhos";
export const SAVE_PERMISSION =
  "Guardar rascunhos exige permissão para configurar mercados e atualizar preços.";
export const SAVE_NOTHING = "Selecione pelo menos uma linha guardável.";
export const NO_ROWS = "Este mercado não tem preços ativos em euros para sugerir.";
export const LOAD_ERROR = "Não foi possível carregar as sugestões de preço.";
export const BELOW_MINIMUM_ROW = "Abaixo do mínimo: edite o valor para o poder guardar.";
export const AMOUNT_INVALID = "Valor inválido.";
export const RATE_AS_OF = "Taxa de referência de";
export const NO_CURRENT = "Sem preço";
export const DRAFT_SUFFIX = "rascunho";
export const ACTIVE_SUFFIX = "ativo";
export const SAVE_SUCCESS = "Rascunhos guardados.";
export const SAVE_PARTIAL = "Alguns rascunhos não foram guardados.";
export const AMOUNT_BELOW_MINIMUM_MESSAGE = "Valor abaixo do preço mínimo para esta moeda.";

export const FX_RATE_MAX_AGE_HOURS = 48;
export const WARNING_QUOTE_SANDBOX = "Cotação de teste";
export const WARNING_QUOTE_MANUAL = "Cotação manual";
export const WARNING_QUOTE_STALE = "Cotação desatualizada";
export const WARNING_RATE_OLD = "Taxa de referência com mais de 48 horas";
export const WARNING_ACTIVATION_NOTE =
  "A ativação exige cotação de produção, fornecida pelo fornecedor e atual.";

export const DRIFT_TITLE = "Desvio cambial";
export const DRIFT_INTRO =
  "Compara a margem dos preços ativos nesta moeda com o mínimo, à taxa de referência atual. Só leitura: reajustar preços é uma ação deliberada na ferramenta acima.";
export const WARNING_BPS_LABEL = "Faixa de aviso (pontos-base do mínimo)";
export const WARNING_BPS_HINT = "1000 = 10% do mínimo acima do mínimo.";
export const WARNING_BPS_INVALID = "Indique um valor entre 0 e 10000.";
export const DRIFT_BLOCKED_TITLE = "Bloqueados (abaixo do mínimo)";
export const DRIFT_WARNING_TITLE = "Em aviso (perto do mínimo)";
export const DRIFT_UNKNOWN_TITLE = "Sem cálculo possível";
export const DRIFT_OK_UNTRUSTED = "Dentro da margem mas com cotação não fiável:";
export const DRIFT_OK_COUNT = "Preços dentro da margem:";
export const DRIFT_EMPTY = "Sem preços ativos nesta moeda.";
export const DRIFT_ALL_OK = "Nenhum preço em aviso ou bloqueado.";
export const DRIFT_LOAD_ERROR = "Não foi possível carregar o relatório de desvio.";
export const DRIFT_SHORTFALL = "Em falta";
export const DRIFT_MARGIN = "Margem";
export const DRIFT_REQUIRED = "Mínimo de margem";
export const DRIFT_SUGGESTED = "Novo preço sugerido";
export const DRIFT_CURRENT = "Preço atual";

const statusLabels: Record<string, string> = {
  [SuggestionStatus.Ok]: "Dentro do mínimo",
  [SuggestionStatus.BelowMinimum]: "Abaixo do mínimo",
  [SuggestionStatus.CostUnknown]: "Custo por apurar",
  [SuggestionStatus.FxRateMissing]: "Sem taxa de câmbio",
  [SuggestionStatus.FxBufferUnknown]: "Margem de câmbio não definida",
  [SuggestionStatus.CurrencyNotReleased]: "Moeda não libertada",
  [SuggestionStatus.MultiCurrencyNotReady]: "Multimoeda ainda não ativada",
  [SuggestionStatus.CurrencyMismatch]: "Cotação de custo noutra moeda",
  [SuggestionStatus.MarginUnset]: "Margem mínima não definida",
  [SuggestionStatus.ShippingUnset]: "Portes do mercado não definidos",
  [SuggestionStatus.PaymentMethodMissing]: "Sem método de pagamento ativo",
  [SuggestionStatus.FeeUnknown]: "Taxas de pagamento em falta para esta moeda",
  [SuggestionStatus.PriceUnknown]: "Preço por definir",
  [SuggestionStatus.Impossible]: "Mínimo impossível de calcular",
  [SuggestionStatus.QuoteSandbox]: WARNING_QUOTE_SANDBOX,
  [SuggestionStatus.QuoteManual]: WARNING_QUOTE_MANUAL,
  [SuggestionStatus.QuoteStale]: WARNING_QUOTE_STALE,
};
const STATUS_FALLBACK = "Não calculável";

export const statusLabel = (status: string) => statusLabels[status] ?? STATUS_FALLBACK;

export type StatusChipTone = "success" | "negative" | "warning" | "neutral";

export function statusTone(status: string): StatusChipTone {
  if (status === SuggestionStatus.Ok) return "success";
  if (status === SuggestionStatus.BelowMinimum) return "negative";
  return "warning";
}

const bandLabels: Record<string, string> = {
  [DriftBand.Ok]: "Dentro da margem",
  [DriftBand.Warning]: "Aviso",
  [DriftBand.Blocked]: "Bloqueado",
  [DriftBand.Unknown]: STATUS_FALLBACK,
};
export const bandLabel = (band: string) => bandLabels[band] ?? STATUS_FALLBACK;

export function trustWarnings(trust: QuoteTrust): string[] {
  const warnings: string[] = [];
  if (trust.quoteEnvironment === "sandbox") warnings.push(WARNING_QUOTE_SANDBOX);
  if (trust.quoteSource === "manual") warnings.push(WARNING_QUOTE_MANUAL);
  if (trust.quoteStale) warnings.push(WARNING_QUOTE_STALE);
  return warnings;
}

export const isRateOld = (ageHours: number | null) =>
  ageHours !== null && ageHours > FX_RATE_MAX_AGE_HOURS;

export function parseEnding(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,2}$/.test(trimmed)) return null;
  return Number(trimmed);
}

export function parseWarningBps(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,5}$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return value <= 10000 ? value : null;
}

export function parseAmountToCents(text: string): number | null {
  const match = /^(\d{1,7})(?:[.,](\d{1,2}))?$/.exec(text.trim().replace(/\s/g, ""));
  if (!match) return null;
  const units = Number(match[1]);
  const fraction = Number((match[2] ?? "").padEnd(2, "0"));
  const cents = units * 100 + fraction;
  return cents >= 1 && cents <= PRICE_CENTS_MAX ? cents : null;
}

export function formatCentsInput(cents: number | null): string {
  if (cents === null) return "";
  const units = Math.floor(cents / 100);
  const fraction = cents - units * 100;
  return `${units},${String(fraction).padStart(2, "0")}`;
}

export type RowDecision = {
  cents: number | null;
  belowMinimum: boolean;
  saveable: boolean;
};

export function decideRow(row: PriceSuggestionRow, amountText: string): RowDecision {
  const cents = parseAmountToCents(amountText);
  const known = row.status === SuggestionStatus.Ok || row.status === SuggestionStatus.BelowMinimum;
  const belowMinimum = cents !== null && row.minPriceCents !== null && cents < row.minPriceCents;
  const saveable =
    known &&
    cents !== null &&
    row.minPriceCents !== null &&
    !belowMinimum &&
    cents !== row.currentPriceCents;
  return { cents, belowMinimum, saveable };
}
