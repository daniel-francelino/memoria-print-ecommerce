export const OVERVIEW_ALERTS_TITLE = "Merece atenção";
export const OVERVIEW_OPEN_ARROW = "Ver análise →";

export const OVERVIEW_NOT_FOUND_BODY =
  "Pode ser link quebrado ou robô com agente de navegador. Isso distorce as outras métricas de humanos.";
export const OVERVIEW_BOT_DAY_BODY = "Um pico de robôs não indica problema por si só.";
export const OVERVIEW_BOT_DAY_LINK = "Ver rastreadores →";
export const OVERVIEW_COUNTRY_MISSING_TITLE = "País indisponível";
export const OVERVIEW_COUNTRY_MISSING_BODY =
  "Todo o tráfego chega como “Sem dado”: o país da Cloudflare não está chegando ao servidor.";
export const OVERVIEW_COUNTRY_MISSING_LINK = "Ver países →";

export const OVERVIEW_LOADING = "Carregando";
export const OVERVIEW_KPI_HUMANS_HINT = "estimativa";
export const overviewBotShareHintOf = (bots: string, total: string) =>
  `${bots} de ${total} renderizações`;
export const overviewPaidHintOf = (chip: string, paid: string, started: string) =>
  `${chip} · ${paid} de ${started} checkouts iniciados`;

export const OVERVIEW_TRAFFIC_DESCRIPTION = "Renderizações de páginas da loja, por dia";
export const OVERVIEW_TRAFFIC_EMPTY = "Sem renderizações no período.";
export const OVERVIEW_FUNNEL_DESCRIPTION = "Da sacola ao pagamento";
export const OVERVIEW_FUNNEL_EMPTY = "Sem eventos de compra nos últimos 30 dias.";
export const OVERVIEW_FUNNEL_BARS_EMPTY = "Sem etapas para mostrar.";
export const OVERVIEW_SOURCES_DESCRIPTION = "Como as pessoas chegam à loja";
export const OVERVIEW_SOURCES_EMPTY = "Sem origens registradas no período.";
export const OVERVIEW_DIRECT_NOTE =
  "“Direto” está inflado: apps e assistentes de IA omitem a origem.";
export const OVERVIEW_CRAWLERS_DESCRIPTION = "Renderizações de robôs, por tipo de página";
export const OVERVIEW_CRAWLERS_EMPTY = "Nenhum robô leu a loja no período.";
export const overviewCrawlersTotalOf = (total: string) => `${total} renderizações de robôs`;
export const OVERVIEW_COUNTRIES_DESCRIPTION = "De onde vêm as visitas";
export const OVERVIEW_COUNTRIES_EMPTY =
  "Sem país por enquanto: o país não está chegando ao servidor ou ainda não há visitas.";
export const OVERVIEW_COUNTRIES_LIST_LABEL = "Países com mais pessoas";
export const OVERVIEW_ITEMS_DESCRIPTION = "O que mais é visto e vai para a sacola";
export const OVERVIEW_ITEMS_EMPTY = "Ainda sem volume";
export const OVERVIEW_ITEMS_EMPTY_BODY = "O ranking entra quando um produto chegar ao mínimo.";
export const OVERVIEW_ITEMS_TOP_LABEL = "Produto mais visto";
export const OVERVIEW_CONSENT_DESCRIPTION = "Eventos de quem aceitou a medição";
export const OVERVIEW_CONSENT_EMPTY = "Ainda não há eventos gravados.";
export const OVERVIEW_CONSENT_OFF = "Medição do navegador desligada.";
export const overviewConsentLineOf = (total: string) =>
  `${total} eventos registrados · só de quem aceitou, não é o total`;
export const OVERVIEW_SECTIONS_LABEL = "Resumo por análise";

export const overviewCardLoadingOf = (title: string) => `Carregando ${title}`;

export const OVERVIEW_TRAFFIC_EMPTY_TITLE = "Sem renderizações ainda";
export const OVERVIEW_TRAFFIC_EMPTY_BODY =
  "Quando alguém abrir uma página da loja, o gráfico por dia aparece aqui.";
export const OVERVIEW_FUNNEL_EMPTY_TITLE = "Nenhuma sacola recente";
export const OVERVIEW_FUNNEL_EMPTY_BODY =
  "Quando alguém colocar um print na sacola, as etapas aparecem aqui.";
export const OVERVIEW_SOURCES_EMPTY_TITLE = "Sem origens ainda";
export const OVERVIEW_SOURCES_EMPTY_BODY =
  "Assim que chegarem visitas, mostramos de onde elas vêm.";
export const OVERVIEW_CRAWLERS_EMPTY_TITLE = "Nenhum robô por aqui";
export const OVERVIEW_CRAWLERS_EMPTY_BODY =
  "Robôs de busca costumam chegar depois que a loja está pública e indexada.";
export const OVERVIEW_COUNTRIES_EMPTY_TITLE = "Sem países ainda";
export const OVERVIEW_COUNTRIES_EMPTY_BODY =
  "Quando houver visitas, os países mais vistos aparecem aqui.";
export const OVERVIEW_COUNTRIES_NO_GEO_TITLE = "País ainda não identificado";
export const OVERVIEW_COUNTRIES_NO_GEO_BODY =
  "As visitas chegam como “Sem dado”. A tela de países explica como conferir a Cloudflare.";
export const OVERVIEW_CONSENT_OFF_TITLE = "Medição do navegador desligada";
export const OVERVIEW_CONSENT_OFF_BODY =
  "Quando for ligada, os eventos de quem aceitar voltam a aparecer aqui.";
