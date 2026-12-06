import {
  RENDER_RULE_VERSION,
  RenderActor,
  RenderKind,
  RenderSource,
} from "@/lib/shared/analytics/render-constants";
import { ItemFlag, ItemStep, MIN_HUMAN_RENDERS, SMALL_CELL_LIMIT } from "./derive";

export const PAGE_TITLE = "Análise da loja";
export const PAGE_DESCRIPTION =
  "Navegação na loja pública, origem das visitas, funil e produtos que funcionam. Só contagens agregadas feitas pelo servidor: sem cookies, sem IP e sem identificar visitantes.";
export const BREADCRUMB_GROUP = "Operação";

export const PERIOD_LABEL = "Período";
export const PERIOD_NOTE = "Dias UTC inteiros, hoje incluído. O máximo é 13 meses.";
export const periodOptionLabelOf = (days: number) =>
  days === 365 ? "Últimos 12 meses" : `Últimos ${days} dias`;

export const TAB_TRAFFIC = "Tráfego";
export const TAB_SOURCES = "Origens";
export const TAB_FUNNEL = "Funil";
export const TAB_ITEMS = "Produtos e coleções";
export const TAB_CRAWLERS = "Rastreadores";

export const LOADING = "Carregando…";
export const EMPTY = "Sem dados no período.";
export const RETRY = "Tentar de novo";
export const LOAD_ERROR_FALLBACK = "Não foi possível carregar os dados.";
export const NO_VALUE = "—";
export const TOTAL_LABEL = "Total";
export const REMOVED_ITEM = "Item removido";
export const UTM_JOINER = " / ";
export const UTM_NONE = "sem valor";
export const SMALL_CELL_TEXT = `< ${SMALL_CELL_LIMIT}`;

export const NOTICE_OFF_TITLE = "Contagem de renderizações desligada";
export const NOTICE_OFF_TEXT =
  "A opção analytics_render_enabled está desligada: a loja não grava novas renderizações. Tráfego, origens, produtos e rastreadores só mostram o que foi gravado antes. Adições à sacola e funil continuam funcionando.";
export const NOTICE_LOWER_BOUND_TITLE = "Limite inferior";
export const NOTICE_LOWER_BOUND_TEXT =
  "Se a loja for servida por cache (CDN), as visitas atendidas pelo cache não chegam ao servidor e não são contadas. Até a verificação do cache, trate as contagens de renderizações como limite inferior, nunca como total.";
export const NOTICE_STATUS_ERROR = "Não foi possível verificar se a contagem está ligada.";

export const ESTIMATE_LABEL = `estimativa, regras v${RENDER_RULE_VERSION}`;
export const rulesLabelOf = (versions: readonly number[]) =>
  versions.length === 0
    ? ESTIMATE_LABEL
    : `estimativa, regras ${versions.map((version) => `v${version}`).join(", ")}`;
export const RULES_MIXED =
  "O período mistura versões das regras de classificação: as séries não são totalmente comparáveis.";

export const KIND_LABEL: Record<RenderKind, string> = {
  [RenderKind.Home]: "Página inicial",
  [RenderKind.CollectionIndex]: "Lista de coleções",
  [RenderKind.Collection]: "Coleção",
  [RenderKind.Product]: "Produto",
  [RenderKind.CmsPage]: "Página do site",
  [RenderKind.Noindex]: "Sacola, pagamento e conta (noindex)",
  [RenderKind.NotFound]: "Não encontrada (404)",
  [RenderKind.Other]: "Outras",
};

export const ACTOR_LABEL: Record<RenderActor, string> = {
  [RenderActor.LikelyHuman]: "Provavelmente humano",
  [RenderActor.SearchBot]: "Robô de busca",
  [RenderActor.AiCrawler]: "Rastreador de IA",
  [RenderActor.AiUserFetch]: "IA a pedido do usuário",
  [RenderActor.AutomatedUnknown]: "Automático não identificado",
};

export const SOURCE_LABEL: Record<RenderSource, string> = {
  [RenderSource.Direct]: "Direto",
  [RenderSource.Search]: "Busca",
  [RenderSource.Social]: "Redes sociais",
  [RenderSource.AiAssistant]: "Assistente de IA",
  [RenderSource.Messaging]: "Mensagens e e-mail",
  [RenderSource.Paid]: "Pago",
  [RenderSource.Referral]: "Outro site",
  [RenderSource.Internal]: "Interno",
};

export const STEP_LABEL: Record<ItemStep, string> = {
  [ItemStep.Render]: "Visualização → sacola",
  [ItemStep.AddToBag]: "Sacola → checkout",
  [ItemStep.Started]: "Checkout → pago",
  [ItemStep.Paid]: "Pago",
};

export const FLAG_LABEL: Record<ItemFlag, string> = {
  [ItemFlag.QuickAdd]: "adição rápida",
  [ItemFlag.BagBelowStarted]: "contagem parcial",
  [ItemFlag.PaidAboveStarted]: "dados inconsistentes",
};
export const FLAG_HINT: Record<ItemFlag, string> = {
  [ItemFlag.QuickAdd]:
    "Mais adições à sacola do que visualizações: adição rápida nos cartões ou contagem de visualizações parcial. O valor não é limitado a 100%.",
  [ItemFlag.BagBelowStarted]:
    "Mais checkouts iniciados do que adições contadas: a contagem de adições começou depois de alguns checkouts.",
  [ItemFlag.PaidAboveStarted]:
    "Mais pagos do que checkouts iniciados. Não deveria acontecer: precisa de verificação.",
};
export const QUALITY_FLAG =
  "Atenção: há itens com mais pagos do que checkouts iniciados. Os dados estão inconsistentes e precisam de verificação.";

export const TRAFFIC_TITLE = "Tráfego da loja";
export const TRAFFIC_NOTE =
  "Renderizações de páginas da loja, separadas entre humanos e robôs pelo agente do navegador. A divisão é uma estimativa: o agente pode ser falsificado e os IPs não são verificados. Agente vazio conta como robô.";
export const TRAFFIC_SPLIT_TITLE = "Humanos e robôs";
export const TRAFFIC_DAYS_TITLE = "Por dia";
export const TRAFFIC_COUNTRY_TITLE = "Por país do visitante";
export const TRAFFIC_LANDING_TITLE = "Páginas mais vistas por humanos";
export const COL_DAY = "Dia";
export const COL_COUNTRY = "País";
export const COL_PAGE = "Página";
export const COL_HUMAN = "Humanos";
export const COL_BOTS = "Robôs";
export const COL_TOTAL = "Total";
export const COL_SHARE = "Participação";
export const COL_BOT_SHARE = "Robôs (estimativa)";
export const COL_SOURCE = "Origem";
export const COL_HOST = "Site de origem";
export const COL_UTM = "UTM (origem / meio)";
export const COL_ITEM = "Item";
export const COL_KIND = "Tipo";
export const COL_VIEWS = "Visualizações (humanos)";
export const COL_BOT_VIEWS = "Visualizações (robôs)";
export const COL_BAG = "Na sacola";
export const COL_STARTED = "Checkout iniciado";
export const COL_PAID = "Pago";
export const COL_BAG_RATE = "Sacola / visualizações";
export const COL_EXIT = "Saída principal";
export const COL_FLAGS = "Avisos";
export const BOT_SHARE_LABEL = "Parcela de robôs";
export const TOTAL_RENDERS_LABEL = "Renderizações contadas";

export const SOURCES_TITLE = "Origens das visitas";
export const SOURCES_NOTE =
  "Só renderizações de humanos prováveis; visitas internas ficam de fora. O site de origem aparece só para busca, redes sociais, assistentes de IA e mensagens. Direto está inflado: assistentes de IA e aplicativos costumam omitir a origem.";
export const SOURCES_CLASS_TITLE = "Por tipo de origem";
export const SOURCES_HOST_TITLE = "Sites de origem listados";
export const SOURCES_UTM_TITLE = "UTM permitidos";
export const SOURCES_LIMIT_NOTE =
  "Este relatório mostra a participação nas visitas. A conversão por origem não existe: ligar uma venda à origem exigiria identificar o visitante, o que precisa de consentimento.";

export const FUNNEL_NOTE =
  "O funil abaixo cobre os últimos 30 dias, independente do período escolhido nesta página.";

export const ITEMS_TITLE = "Produtos e coleções";
export const ITEMS_NOTE = `Contagens agregadas, não coortes: a sacola vem do contador do servidor e checkout iniciado e pago vêm dos checkouts criados no período (um checkout com o produto conta uma vez). Células abaixo de ${SMALL_CELL_LIMIT} aparecem como "${SMALL_CELL_TEXT}". Coleções só têm visualizações.`;
export const WORKS_TITLE = "O que funciona";
export const WEAK_TITLE = "Pontos fracos";
export const WORKS_NOTE = `Produtos com pelo menos ${MIN_HUMAN_RENDERS} visualizações de humanos no período, ordenados por pagos e depois por adições à sacola.`;
export const WEAK_NOTE = `Produtos com pelo menos ${MIN_HUMAN_RENDERS} visualizações de humanos e nenhuma venda paga, os mais vistos primeiro.`;
export const RANKING_EMPTY = `Ainda não há produtos com ${MIN_HUMAN_RENDERS} visualizações de humanos no período. Com menos volume, qualquer ranking seria ruído.`;
export const PRODUCTS_TITLE = "Por produto";
export const COLLECTIONS_TITLE = "Por coleção";
export const EXIT_NOTE = `Saída principal: o passo com a maior perda proporcional entre visualização, sacola, checkout e pago, só com ${MIN_HUMAN_RENDERS} visualizações de humanos ou mais. É uma leitura agregada, não de uma mesma pessoa.`;
export const countersSinceOf = (since: string | null) =>
  since === null
    ? "Ainda não há adições à sacola contadas."
    : `Adições à sacola contadas desde ${since}.`;

export const CRAWLERS_TITLE = "Rastreadores e robôs";
export const CRAWLERS_NOTE =
  "Só a classe do robô, por tipo de página, produto e coleção. Nada de IP nem do agente do navegador. A análise nunca bloqueia ninguém.";
export const CRAWLERS_KIND_TITLE = "Por tipo de página";
export const CRAWLERS_ITEMS_TITLE = "Por produto e coleção";
export const CRAWLERS_NOT_FOUND = "Robôs em páginas não encontradas (404)";
export const CRAWLERS_NOINDEX = "Robôs em páginas noindex (sacola, pagamento, conta)";
export const CRAWLERS_ITEMS_EMPTY = "Nenhum robô em produtos ou coleções no período.";

export const UNKNOWN_TITLE = "O que você não vai saber por aqui";
export const UNKNOWN_ITEMS: readonly string[] = [
  "Visitantes únicos, retornos e tempo de visita: não há identificador sem consentimento.",
  "Que páginas uma pessoa viu antes de comprar: exigiria ligar a pessoa às visitas.",
  "Conversão por origem: só a participação nas visitas.",
  "Tamanhos, cliques no WhatsApp, rolagem e erros de formulário: eventos do navegador dependem de consentimento.",
  "Termos de busca: não são guardados.",
  "A parcela real de robôs: o agente pode ser falsificado e não há verificação de IP.",
  "Cancelado ou expirado no pagamento: ainda não são separados.",
  "Dados de países ainda fechados: ficam em zero até a abertura.",
];
