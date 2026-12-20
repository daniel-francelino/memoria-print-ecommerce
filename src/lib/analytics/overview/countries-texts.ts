import { GEO_MIN_CELL } from "./cells";
import { MIN_HUMAN_RENDERS } from "./derive";

export const MAP_TITLE = "Mapa";
export const MAP_SUBTITLE_VISITS = "Renderizações de pessoas prováveis, um bloco por país.";
export const MAP_SUBTITLE_PAID = "Compras pagas, um bloco por país.";
export const MAP_VIEW_LABEL = "Tipo de mapa";
export const MAP_VIEW_TILES = "Blocos";
export const MAP_VIEW_GLOBE = "Globo";
export const MAP_TILES_LABEL = "Mapa-múndi em blocos, um bloco por país";
export const MAP_LEGEND_LOW = "Menos";
export const MAP_LEGEND_HIGH = "Mais";
export const MAP_LEGEND_NOTE = `Todo país com pelo menos ${GEO_MIN_CELL} ocorrência aparece com o valor real.`;
export const MAP_UNPLACED_TITLE = "Também com ocorrências";
export const MAP_EMPTY_ART_TITLE = "O mapa aparece quando o país chegar";
export const MAP_EMPTY_ART_BODY =
  "Todo país com ocorrência aparece no mapa, com o valor real. Hoje as visitas chegam como “Sem dado”.";
export const MAP_VERIFY_BUTTON = "Ver como verificar";
export const MAP_SELECT_HINT = "Selecione um país para ver as cidades.";

export const mapTileLabelOf = (name: string, value: number) =>
  `${name}: ${value} ${value === 1 ? "ocorrência" : "ocorrências"}`;

export const mapTilesSummaryOf = (count: number, topName: string | null, topValue: number) =>
  topName
    ? `${count === 1 ? "1 país" : `${count} países`} no mapa. Maior: ${topName}, ${topValue}.`
    : "Nenhum país no mapa.";

export const COUNTRIES_STRIP_TITLE = "Nenhuma visita chegou com país.";
export const countriesNoGeoBodyOf = (total: string) =>
  `Todas as ${total} renderizações aparecem como “Sem dado”: a hospedagem não está enviando o país ao servidor.`;
export const COUNTRIES_NO_GEO_LINK = "Ver como verificar →";
export const countriesTableSubtitleOf = (rules: string) =>
  `${rules.charAt(0).toUpperCase()}${rules.slice(1)}. Renderizações de páginas, não pessoas.`;
export const COUNTRIES_RANKINGS_TITLE = "Rankings por país";
export const countriesRankingsCountOf = (panels: number, empty: number) =>
  empty === panels ? `${panels} painéis vazios` : `${panels} painéis`;
export const countriesSeriesCountOf = (scope: string, rows: number) =>
  `${scope} · ${rows} ${rows === 1 ? "linha" : "linhas"}`;
export const countriesNoticesCountOf = (count: number) =>
  `${count} ${count === 1 ? "aviso" : "avisos"}`;
export const COUNTRIES_TABLE_TOGGLE = "Tráfego por país e tipo de visitante";
export const COUNTRIES_BARS_PEOPLE_LABEL = "Pessoas prováveis por país";
export const COUNTRIES_BARS_ROBOTS_LABEL = "Robôs por país";
export const COUNTRIES_SERIES_TOGGLE = "Dados por dia";

export const INTEREST_AVERAGE_LABEL = "Média da loja";
export const interestAverageOf = (value: string) =>
  `Linha tracejada: ${INTEREST_AVERAGE_LABEL} (${value}).`;
export const INTEREST_BARS_LABEL = "Adições à sacola por 100 renderizações de pessoas";
export const INTEREST_ELIGIBLE_NOTE = `Só entram países com pelo menos ${MIN_HUMAN_RENDERS} renderizações de pessoas.`;

export const CITY_BARS_LABEL = "Renderizações de pessoas por cidade";
export const CITY_TABLE_TOGGLE = "Dados por cidade";
export const CITY_PENDING_NOTE =
  "Cidades com poucas ocorrências aparecem só na tabela, sem barra, até a regra nova de privacidade geográfica ser aplicada.";

export const COUNTRIES_LOADING_LABEL = "Carregando países";
export const COUNTRIES_EMPTY_TITLE = "Ainda sem visitas por país";
export const COUNTRIES_EMPTY_BODY = "Quando alguém visitar a loja, os países aparecem aqui.";

export const MAP_EMPTY_VISITS_TITLE = "Nenhum país no mapa ainda";
export const MAP_EMPTY_VISITS_BODY =
  "Quando houver visitas com país identificado, o mapa se preenche.";
export const MAP_EMPTY_NO_GEO_TITLE = "País ainda não identificado";
export const MAP_EMPTY_NO_GEO_BODY =
  "As visitas chegam como “Sem dado”. Assim que a hospedagem enviar o país, o mapa se preenche.";
export const MAP_EMPTY_PAID_TITLE = "Nenhuma compra no mapa ainda";
export const MAP_EMPTY_PAID_BODY = "Quando houver compras pagas com país, elas aparecem aqui.";

export const COUNTRIES_PEOPLE_EMPTY_TITLE = "Nenhum país com pessoas ainda";
export const COUNTRIES_PEOPLE_EMPTY_BODY =
  "Quando pessoas visitarem a loja com país identificado, o ranking aparece aqui.";
export const COUNTRIES_ROBOTS_EMPTY_TITLE = "Nenhum robô por país ainda";
export const COUNTRIES_ROBOTS_EMPTY_BODY = "Os robôs aparecem aqui quando lerem a loja.";
export const COUNTRIES_INTEREST_EMPTY_TITLE = "Interesse por país ainda sem base";
export const COUNTRIES_INTEREST_EMPTY_BODY =
  "O gráfico aparece quando um país reunir visitas de pessoas e adições à sacola suficientes para comparar.";
export const COUNTRIES_SERIES_EMPTY_TITLE = "Nenhum dia para mostrar";
export const COUNTRIES_SERIES_EMPTY_BODY = "Quando houver visitas, os dias aparecem aqui.";

export const CITY_LOADING_LABEL = "Carregando cidades";
export const CITY_OFF_TITLE = "Cidades desligadas";
export const CITY_OFF_BODY =
  "A contagem por cidade está desligada. Quando for ligada, as cidades aparecem aqui.";
export const CITY_NONE_YET_TITLE = "Cidades ainda sem registro";
export const CITY_NONE_YET_BODY =
  "A contagem por cidade ainda não gravou visitas. Quando gravar, elas aparecem aqui.";
export const CITY_NONE_PERIOD_TITLE = "Nenhuma cidade neste período";
export const CITY_NONE_PERIOD_BODY =
  "Neste país, nenhuma visita trouxe cidade. Tente um período maior.";
export const CITY_TABLE_ONLY_TITLE = "Cidades só na tabela";
export const CITY_TABLE_ONLY_BODY =
  "Ainda não há cidades com barra. Elas aparecem na tabela abaixo.";
