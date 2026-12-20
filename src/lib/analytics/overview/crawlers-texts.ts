import { SMALL_CELL_LIMIT } from "@/lib/analytics/overview/cells";

export const CRAWLERS_KIND_CHART_NOTE = "Quem lê cada parte da loja, por tipo de robô.";
export const CRAWLERS_KIND_DATA_TITLE = "Dados por tipo de página";
export const CRAWLERS_KIND_EMPTY = "Nenhum robô leu a loja no período.";
export const CRAWLERS_ITEMS_NOTE = "Ordenado por total, do maior para o menor.";
export const CRAWLERS_ITEMS_SEARCH_LABEL = "Buscar produto ou coleção";
export const CRAWLERS_TAB_PRODUCTS = "Produtos";
export const CRAWLERS_TAB_COLLECTIONS = "Coleções";
export const CRAWLERS_KIND_EMPTY_TITLE = "Nenhum robô passou por aqui";
export const CRAWLERS_KIND_EMPTY_BODY =
  "Robôs de busca e de IA aparecem depois que a loja está pública e indexada.";
export const CRAWLERS_ITEMS_EMPTY_TITLE = "Nenhum item lido por robôs";
export const CRAWLERS_ITEMS_EMPTY_BODY =
  "Quando um robô abrir um produto ou uma coleção, ele entra nesta lista.";
export const CRAWLERS_TAB_EMPTY_TITLE = "Nada neste tipo de item";
export const CRAWLERS_TAB_EMPTY_BODY = "Nenhum robô leu este tipo de item. Veja a outra aba.";
export const CRAWLERS_CLEAR_SEARCH = "Limpar busca";
export const CRAWLERS_SMALL_NOTE = `Valores abaixo de ${SMALL_CELL_LIMIT} aparecem como "< ${SMALL_CELL_LIMIT}".`;

export const CRAWLERS_ALERT_NOT_FOUND_TITLE = "robôs em páginas 404";
export const CRAWLERS_ALERT_NOT_FOUND_BODY =
  "Rastreamento gastando visitas em páginas que não existem.";
export const CRAWLERS_ALERT_NOINDEX_TITLE = "robôs em páginas noindex";
export const CRAWLERS_ALERT_NOINDEX_BODY =
  "Sacola, pagamento e conta. Vale conferir o robots.txt da loja.";
export const CRAWLERS_ALERT_HELP =
  "Como verificar: abra o robots.txt da loja no navegador e confira se essas áreas aparecem como bloqueadas.";
export const CRAWLERS_ALERTS_LABEL = "Avisos de rastreamento";

export const crawlersAlertTitle = (count: string, title: string) => `${count} ${title}`;
