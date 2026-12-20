import { GEO_MIN_CELL } from "@/lib/analytics/overview/cells";

export const GLOBE_TITLE = "Mapa";
export const GLOBE_METRIC_LABEL = "Métrica do mapa";
export const GLOBE_METRIC_VISITS = "Visitas";
export const GLOBE_METRIC_PAID = "Compras";
export const GLOBE_LOADING_LABEL = "Carregando o mapa";
export const GLOBE_UNAVAILABLE_TITLE = "Mapa indisponível";
export const GLOBE_UNAVAILABLE_TEXT =
  "Este navegador não conseguiu desenhar o globo. Os mesmos números estão no mapa em blocos e na tabela de países.";
export const GLOBE_TABLE_HINT = "A tabela de países abaixo traz os mesmos números em texto.";
export const GLOBE_MASK_NOTE = `Todo país com pelo menos ${GEO_MIN_CELL} ocorrência aparece no mapa.`;
export const GLOBE_LEGEND = "Quanto maior o ponto, maior o valor do país.";
export const globeSummaryOf = (count: number) =>
  count === 1 ? "1 país no mapa." : `${count} países no mapa.`;
