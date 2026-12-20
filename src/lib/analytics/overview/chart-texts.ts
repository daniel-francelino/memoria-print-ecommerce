import { SMALL_CELL_LIMIT } from "@/lib/analytics/overview/cells";

export const CHART_MODE_LABEL = "Modo do gráfico";
export const CHART_MODE_ABSOLUTE = "Absoluto";
export const CHART_MODE_PERCENT = "Percentual";
export const CHART_LOADING_LABEL = "Carregando o gráfico";
export const CHART_NO_RECORD = "Sem registro";
export const CHART_SMALL_NOTE = `Valores abaixo de ${SMALL_CELL_LIMIT} não aparecem nas barras.`;
export const CHART_SMALL_TOOLTIP_SUFFIX = "valor omitido por privacidade";

export const dayChartSummary = (days: number, peakLabel: string | null, gaps: number) => {
  const parts = [`Gráfico de barras por dia com ${days} dias.`];
  if (peakLabel) parts.push(`Maior dia: ${peakLabel}.`);
  if (gaps > 0) parts.push(`${gaps} ${gaps === 1 ? "dia sem registro" : "dias sem registro"}.`);
  return parts.join(" ");
};

export const rankedChartSummary = (rows: number, topLabel: string | null) =>
  topLabel
    ? `Barras ordenadas com ${rows} itens. Primeiro: ${topLabel}.`
    : `Barras ordenadas com ${rows} itens.`;

export const stackedChartSummary = (parts: string[]) => `Barra empilhada: ${parts.join(", ")}.`;

export const dataToggleLabel = (title: string, rows: number) =>
  `${title} · ${rows} ${rows === 1 ? "linha" : "linhas"}`;

export const TOOLBAR_SEARCH_PLACEHOLDER = "Buscar item";
export const TOOLBAR_SHOW_ALL = "Ver todos";
export const TOOLBAR_SHOW_LESS = "Ver menos";
export const TOOLBAR_NO_MATCH = "Nenhum item encontrado para essa busca.";
export const TOOLBAR_TABS_LABEL = "Tipo de item";

export const toolbarShowAllLabel = (total: number) => `${TOOLBAR_SHOW_ALL} (${total})`;

export const HIDDEN_COLUMN_SHOW = "Mostrar";
export const hiddenColumnNotice = (header: string) =>
  `Coluna ${header} oculta: 0 em todos os itens.`;
export const hiddenColumnShowLabel = (header: string) => ` coluna ${header}`;
