export const TRAFFIC_ALERT_NOT_FOUND_DISMISS_KEY = "analytics-traffic-not-found-dismissed";
export const TRAFFIC_ALERT_BOT_DAY_DISMISS_KEY = "analytics-traffic-bot-day-dismissed";

export const TRAFFIC_ALERT_REGION = "Merece atenção";
export const TRAFFIC_ALERT_DISMISS = "Dispensar";
export const TRAFFIC_ALERT_DISMISS_LABEL = "Dispensar aviso";

export const notFoundAlertTitle = (
  counts: { notFound: string; humans: string; percent: string } | null,
) =>
  counts
    ? `${counts.notFound} de ${counts.humans} humanos (${counts.percent}) caíram em páginas 404`
    : "Quase todos os humanos caíram em páginas 404";
export const TRAFFIC_ALERT_NOT_FOUND_TEXT =
  "Isso distorce todas as outras métricas de humanos. Vale conferir links quebrados (sitemap, Instagram, e-mails) ou robôs com agente de navegador.";

export const botDayAlertTitle = (day: string, percent: string | null) =>
  percent
    ? `Em ${day}, ${percent} das renderizações foram de robôs`
    : `Em ${day}, quase todas as renderizações foram de robôs`;
export const TRAFFIC_ALERT_BOT_DAY_TEXT =
  "Um pico de robôs não indica problema por si só, mas vale lembrar dele ao ler os números de humanos desse dia.";

export const TRAFFIC_ALERT_NOT_FOUND_ACTION = "Ver URLs 404";
export const TRAFFIC_ALERT_BOT_DAY_ACTION = "Ver rastreadores →";
export const TRAFFIC_PAGES_ANCHOR_ID = "traffic-pages";
export const TRAFFIC_SHOW_NOT_FOUND = "Mostrar 404";
export const TRAFFIC_KPI_RENDERS = "Renderizações";
export const trafficChartDescriptionOf = (total: string) =>
  `Renderizações contadas: ${total}. Robôs identificados pelo agente do navegador; agente vazio conta como robô.`;
export const trafficRowsLabelOf = (rows: number) => `${rows} ${rows === 1 ? "linha" : "linhas"}`;

export const TRAFFIC_KPI_HINT_TOTAL = "contadas no período";
export const TRAFFIC_KPI_HINT_ESTIMATE = "estimativa";

export const TRAFFIC_CHART_TITLE = "Humanos e robôs por dia";
export const TRAFFIC_SERIES_HUMANS = "Humanos";
export const TRAFFIC_SERIES_BOTS = "Robôs";
export const TRAFFIC_MODE_BOTS_LABEL = "% de robôs";

export const TRAFFIC_PAGES_TITLE = "Páginas mais vistas por humanos";
export const TRAFFIC_HIDE_NOT_FOUND = "Ocultar 404";
export const TRAFFIC_PAGES_EMPTY = "Nenhuma página com visitas de humanos no período.";

export const TRAFFIC_DATA_TITLE = "Dados por dia";
export const TRAFFIC_DATA_CAPTION = "Renderizações por dia, humanos e robôs";

export const TRAFFIC_EMPTY_TITLE = "Ainda sem visitas neste período";
export const TRAFFIC_EMPTY_DESCRIPTION =
  "Nenhuma página da loja foi aberta nestes dias. Escolha um período maior ou volte quando a loja receber visitas.";
export const TRAFFIC_OFF_TITLE = "A contagem está desligada";
export const TRAFFIC_OFF_DESCRIPTION =
  "Sem contagem ativa, nada novo chega aqui. Ligue a contagem da loja para voltar a acompanhar o tráfego.";

export const TRAFFIC_PAGES_NO_HUMANS_TITLE = "Só robôs por aqui";
export const TRAFFIC_PAGES_NO_HUMANS_DESCRIPTION =
  "Nenhuma página teve visita de gente neste período. Quando chegarem pessoas, as páginas mais vistas aparecem aqui.";
export const TRAFFIC_PAGES_FILTERED_TITLE = "Só havia páginas 404";
export const TRAFFIC_PAGES_FILTERED_DESCRIPTION =
  "Ao ocultar as 404, não sobrou nenhuma página. Desligue a opção para vê-las de novo.";
