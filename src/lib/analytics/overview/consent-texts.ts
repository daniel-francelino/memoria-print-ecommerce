import { SMALL_CELL_LIMIT, SMALL_CELL_TEXT } from "@/lib/analytics/overview/cells";

export const CONSENT_RULE_TEXT =
  "Só conta quem aceitou a medição no navegador. Não é o total de visitantes, não se soma às renderizações do servidor e não há taxa de consentimento.";
export const consentTotalCaption = (since: string | null) =>
  since ? `eventos registrados desde ${since}` : "eventos registrados";
export const CONSENT_CHART_SHOW = "Ver gráfico";
export const CONSENT_CHART_HIDE = "Ocultar gráfico";
export const CONSENT_PRODUCTS_TITLE = "Produtos";
export const CONSENT_COLLECTIONS_TITLE = "Coleções";
export const CONSENT_PRODUCTS_SUBTITLE = "Visualizações e cliques em adicionar à sacola";
export const CONSENT_COLLECTIONS_SUBTITLE = "Visualizações";
export const CONSENT_SEARCH_PLACEHOLDER = "Buscar item";
export const CONSENT_VIEWS_SHORT = "Visual.";
export const CONSENT_CLICKS_PAGE_SHORT = "Cliques na página";
export const CONSENT_APPROX_PREFIX = "≈";
export const CONSENT_ROUND_STEP = 10;
export const CONSENT_DAYS_SUBTITLE = "Eventos do navegador, dias UTC";
export const CONSENT_CHART_LABEL_PRODUCTS = "Visualizações de produto";
export const CONSENT_CHART_LABEL_COLLECTIONS = "Visualizações de coleção";
export const CONSENT_CHART_LABEL_ADD = "Adicionar à sacola";
export const CONSENT_DAYS_DATA_TITLE = "Tabela por dia";
export const CONSENT_ZERO_GLYPH = "·";
export const CONSENT_ZERO_SR = "0";
export const CONSENT_SMALL_SR = `menos de ${SMALL_CELL_LIMIT}`;
export const CONSENT_PRODUCTS_SEARCH = "Buscar produto";
export const CONSENT_COLLECTIONS_SEARCH = "Buscar coleção";
export const CONSENT_DAYS_EMPTY_TITLE = "Sem eventos por dia";
export const CONSENT_DAYS_EMPTY_TEXT =
  "Quando houver visitantes que aceitaram a medição, os dias aparecem aqui.";
export const CONSENT_PRODUCTS_EMPTY_TITLE = "Nenhum produto com eventos";
export const CONSENT_PRODUCTS_EMPTY_TEXT =
  "Os produtos aparecem aqui quando alguém que aceitou a medição os visualizar.";
export const CONSENT_COLLECTIONS_EMPTY_TITLE = "Nenhuma coleção com eventos";
export const CONSENT_COLLECTIONS_EMPTY_TEXT =
  "As coleções aparecem aqui quando alguém que aceitou a medição as visualizar.";
export const CONSENT_FOOTNOTE = `Valores abaixo de ${SMALL_CELL_LIMIT} aparecem como "${SMALL_CELL_TEXT}"; "${CONSENT_ZERO_GLYPH}" significa zero.`;
export const CONSENT_SERIES_KEYS = {
  products: "productViews",
  collections: "collectionViews",
  add: "addToBag",
} as const;
export const CONSENT_COLUMN_KEYS = {
  clicksPage: "clicksProductPage",
  clicksCard: "clicksCard",
} as const;
