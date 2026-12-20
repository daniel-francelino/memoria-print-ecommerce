import { SMALL_CELL_LIMIT } from "@/lib/analytics/overview/cells";
import { FUNNEL_DAYS } from "@/lib/analytics/overview/funnel-types";

export const GLOBE_TITLE = "Mapa";
export const GLOBE_METRIC_LABEL = "Métrica do mapa";
export const GLOBE_METRIC_VISITS = "Visitas";
export const GLOBE_METRIC_PAID = "Compras";
export const GLOBE_LOADING_LABEL = "Carregando o mapa";
export const GLOBE_EMPTY_TITLE = "Nada para mostrar no mapa";
export const GLOBE_EMPTY_VISITS = "Nenhum país com visitas suficientes no período.";
export const GLOBE_EMPTY_PAID = `Nenhum país com compras suficientes nos últimos ${FUNNEL_DAYS} dias.`;
export const GLOBE_UNAVAILABLE_TITLE = "Mapa indisponível";
export const GLOBE_UNAVAILABLE_TEXT =
  "Este navegador não conseguiu desenhar o mapa. Os mesmos números estão na tabela de países abaixo.";
export const GLOBE_TABLE_HINT = "A tabela de países abaixo traz os mesmos números em texto.";
export const GLOBE_MASK_NOTE = `Países com menos de ${SMALL_CELL_LIMIT} ocorrências não aparecem no mapa.`;
export const GLOBE_LEGEND = "Quanto maior o ponto, maior o valor do país.";
export const globeSummaryOf = (count: number) =>
  count === 1 ? "1 país no mapa." : `${count} países no mapa.`;
