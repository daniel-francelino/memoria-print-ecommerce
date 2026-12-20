export const FUNNEL_RATE_BAG_TO_CHECKOUT = "Sacola → checkout";
export const FUNNEL_RATE_CHECKOUT_TO_PAID = "Checkout → pago";
export const FUNNEL_RATE_BAG_TO_PAID = "Sacola → pago";
export const FUNNEL_RATE_MASKED_HINT = "Base abaixo de 5";
export const FUNNEL_RATES_LABEL = "Taxas do funil";

export const funnelRateHintOf = (numerator: number, denominator: number) =>
  `${numerator} de ${denominator}`;

export const FUNNEL_CHART_NOTE =
  "Cada barra é uma etapa; a queda entre etapas aparece em terracota.";
export const FUNNEL_CHART_ALL_MARKETS = "todos os mercados";
export const FUNNEL_CHART_TITLE_PREFIX = "Funil da loja · ";
export const funnelChartTitleOf = (market: string) => `${FUNNEL_CHART_TITLE_PREFIX}${market}`;

export const FUNNEL_STEP_VIEWS = "Visualizações";
export const FUNNEL_STEP_VIEWS_NOTE = "não medidas sem consentimento";
export const FUNNEL_STEP_ABANDONED_NOTE =
  "Iniciados menos pagos. Inclui checkouts que aguardam pagamento.";

export const FUNNEL_DROP_AFTER_BAG = "não iniciaram checkout";
export const FUNNEL_DROP_AFTER_CHECKOUT = "não concluíram o pagamento";
export const funnelDropTextOf = (percent: string, reason: string) => `↓ ${percent} ${reason}`;

export const funnelChartSummaryOf = (parts: string[]) => `Funil da loja: ${parts.join(", ")}.`;

export const FUNNEL_GATE_HEADLINE = "Visitantes sem conta enviados ao login";
export const FUNNEL_GATE_SEEN_SUFFIX = "enviados ao login";
export const FUNNEL_GATE_DONE_SUFFIX = "concluíram o login";
export const FUNNEL_GATE_FOOTNOTE =
  "Um mesmo visitante pode contar mais de uma vez. Valores abaixo de 5 aparecem como “< 5”.";

export const FUNNEL_COUNTRY_TABLE_TITLE = "Funil por país";
export const FUNNEL_GATE_TABLE_TITLE = "Conta obrigatória por país";

export const funnelSinceNoteOf = (sinceText: string, marketLabel: string | null) =>
  marketLabel
    ? `${sinceText} Por ter só um mercado (${marketLabel}), a tabela por país fica recolhida.`
    : sinceText;

export const FUNNEL_EMPTY_TITLE = "O funil começa na primeira sacola";
export const FUNNEL_EMPTY_DESCRIPTION =
  "Olhamos os últimos 30 dias. Quando alguém colocar um print na sacola, as etapas aparecem aqui.";
export const FUNNEL_OFF_TITLE = "A contagem está desligada";
export const FUNNEL_OFF_DESCRIPTION =
  "Sem contagem ativa, o funil não recebe etapas novas. Ligue a contagem da loja para voltar a acompanhá-lo.";
