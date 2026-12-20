import {
  RENDER_RULE_VERSION,
  RenderActor,
  RenderKind,
  RenderSource,
} from "@/lib/shared/analytics/render-constants";
import { CountryBucket, TOP_COUNTRIES_LIMIT, VisitorGroup } from "./country-constants";
import { SMALL_CELL_LIMIT, SMALL_CELL_TEXT, NO_VALUE } from "@/lib/analytics/overview/cells";
import { ItemFlag, ItemStep, MIN_HUMAN_RENDERS } from "./derive";
import { FUNNEL_DAYS } from "./funnel-types";

export const PAGE_TITLE = "Análise da loja";
export const PAGE_DESCRIPTION =
  "Navegação na loja pública, origem das visitas, funil e produtos que funcionam. Só contagens agregadas feitas pelo servidor: sem cookies, sem IP e sem identificar visitantes.";
export const BREADCRUMB_GROUP = "Analytics";

export const PERIOD_LABEL = "Período";
export const PERIOD_NOTE = "Dias UTC inteiros, hoje incluído. O máximo é 13 meses.";
export const ABOUT_TITLE = "Sobre estes números";
export const MORE_NOTICES_LABEL = "Mais avisos sobre estes números";
export const SCROLL_HINT = "Arraste a tabela para ver mais colunas.";
export const periodOptionLabelOf = (days: number) =>
  days === 365 ? "Últimos 12 meses" : `Últimos ${days} dias`;

export const TAB_TRAFFIC = "Tráfego";
export const TAB_SOURCES = "Origens";
export const TAB_FUNNEL = "Funil";
export const TAB_ITEMS = "Produtos e coleções";
export const TAB_CRAWLERS = "Rastreadores";
export const TAB_COUNTRIES = "Países e cidades";
export const TAB_CLIENT = "Visitantes com consentimento";

export const TRAFFIC_DESCRIPTION = "Visitas à loja ao longo do tempo, separando pessoas de robôs.";
export const COUNTRIES_DESCRIPTION = "De onde vêm as visitas e o interesse, por país e por cidade.";
export const SOURCES_DESCRIPTION =
  "Como as pessoas chegam à loja: busca, redes sociais, links e campanhas.";
export const FUNNEL_PAGE_DESCRIPTION = "Do primeiro olhar à compra paga, etapa a etapa.";
export const ITEMS_DESCRIPTION = "Produtos e coleções mais vistos e o que vai para a sacola.";
export const CRAWLERS_DESCRIPTION = "Robôs de busca e de IA que leem a loja.";
export const CLIENT_DESCRIPTION = "Eventos de quem aceitou a medição no navegador.";

export const EMPTY = "Sem dados no período.";
export const RETRY = "Tentar de novo";
export const LOAD_ERROR_FALLBACK = "Não foi possível carregar os dados.";
export const TOTAL_LABEL = "Total";
export const REMOVED_ITEM = "Item removido";
export const UTM_JOINER = " / ";
export const UTM_NONE = "sem valor";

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

export const FUNNEL_NOTE = `O funil abaixo cobre os últimos ${FUNNEL_DAYS} dias, independente do período escolhido nesta página.`;
export const FUNNEL_FIXED_CHIP = `Fixo em ${FUNNEL_DAYS} dias`;
export const FUNNEL_TITLE = "Funil da loja";
export const FUNNEL_DESCRIPTION = `Últimos ${FUNNEL_DAYS} dias UTC inteiros (hoje incluído), por país do mercado. Apenas contagens agregadas feitas pelo servidor: sem cookies, sem IP e sem identificar visitantes.`;
export const FUNNEL_BODY_NOTE =
  "Visualizações não são contadas (sem consentimento): a loja não registra eventos do navegador antes de um aviso de consentimento. Checkouts iniciados e pagos vêm dos checkouts da loja criados no período (mesma população): pago é o checkout que está pago agora. Abandonados = iniciados menos pagos e inclui checkouts aguardando pagamento.";
export const FUNNEL_GATE_TITLE = "Conta obrigatória no checkout";
export const FUNNEL_GATE_NOTE =
  'Visitantes sem conta enviados do checkout para o login e quem concluiu o login e chegou ao checkout. Contagens do servidor por navegador, sem identificar ninguém; um mesmo visitante pode contar mais de uma vez e quem conclui o login em outra aba ou aparelho não é contado. Células abaixo de 5 aparecem como "< 5".';
export const FUNNEL_GATE_SEEN = "Enviados ao login";
export const FUNNEL_GATE_DONE = "Login concluído";
export const FUNNEL_GATE_DROP = "Saíram no login";
export const FUNNEL_GATE_DROP_RATE = "Queda no login";
export const FUNNEL_COL_ABANDONED = "Abandonados";
export const FUNNEL_COL_BAG_TO_CHECKOUT = "Sacola → checkout";
export const FUNNEL_COL_CHECKOUT_TO_PAID = "Checkout → pago";
export const FUNNEL_QUALITY_FLAG =
  "Atenção: há mais pagos do que checkouts iniciados. Os dados estão inconsistentes e precisam de verificação.";
export const FUNNEL_QUALITY_MARK = "(!)";
export const FUNNEL_QUALITY_MARK_TEXT = "dados inconsistentes";
export const funnelCountersSinceOf = (since: string | null) =>
  since === null
    ? "Ainda não há adições à sacola contadas."
    : `Contagem de adições à sacola desde ${since}.`;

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

export const GROUP_LABEL: Record<VisitorGroup, string> = {
  [VisitorGroup.Person]: "Pessoa provável",
  [VisitorGroup.Robot]: "Robô",
  [VisitorGroup.AiOnRequest]: "IA a pedido",
};
export const COUNTRY_BUCKET_LABEL: Record<CountryBucket, string> = {
  [CountryBucket.Unknown]: "Desconhecido",
  [CountryBucket.Tor]: "Rede Tor",
  [CountryBucket.Missing]: "Sem dado",
};

export const COUNTRIES_TITLE = "Países dos visitantes";
export const COUNTRIES_NOTE = `País estimado pelo IP, lido pela Cloudflare; o IP não é guardado. Valores são ${ESTIMATE_LABEL}. Células abaixo de ${SMALL_CELL_LIMIT} aparecem como "${SMALL_CELL_TEXT}".`;
export const COUNTRIES_NOTICES: readonly string[] = [
  `"${GROUP_LABEL[VisitorGroup.Person]}" é um limite superior: a classificação usa só o agente do navegador, e robôs que se passam por navegador contam como pessoas.`,
  "Os números são renderizações de páginas, não pessoas: uma pessoa com cinco páginas conta cinco.",
  "O país de um pedido é o país do endereço de entrega (mercado), não de onde veio a visita. Não há conversão por país do visitante.",
];
export const COUNTRIES_NOTICES_MORE: readonly string[] = [
  "VPN, roaming, viagens e proxies de empresas distorcem o país. Não é nacionalidade, idioma nem residência.",
  "O país de um robô é onde fica a rede dele, não o público.",
  `"${GROUP_LABEL[VisitorGroup.AiOnRequest]}" é uma IA buscando a página para uma pessoa: fica separada e não entra em "${GROUP_LABEL[VisitorGroup.Person]}" nem em "${GROUP_LABEL[VisitorGroup.Robot]}".`,
  "A cidade só aparece ao abrir um país, quando a contagem de cidade está ligada.",
  "Os dias são UTC.",
];
export const COUNTRIES_TABLE_TITLE = "Tráfego por país e tipo de visitante";
export const COUNTRIES_PEOPLE_TITLE = "Países de pessoas prováveis";
export const COUNTRIES_PEOPLE_NOTE = `Países com pelo menos ${MIN_HUMAN_RENDERS} renderizações de pessoas prováveis, no máximo ${TOP_COUNTRIES_LIMIT}. Desconhecido, Rede Tor e Sem dado ficam só na tabela geral.`;
export const COUNTRIES_PEOPLE_EMPTY = `Nenhum país chegou a ${MIN_HUMAN_RENDERS} renderizações de pessoas prováveis no período. Com menos volume, qualquer ranking seria ruído.`;
export const COUNTRIES_ROBOTS_TITLE = "Países de robôs";
export const COUNTRIES_ROBOTS_CAPTION = "Origem da rede do robô";
export const COUNTRIES_ROBOTS_NOTE = "Origem da rede do robô, não do público.";
export const COUNTRIES_SERIES_TITLE = "Por dia";
export const COUNTRIES_FILTER_LABEL = "País";
export const COUNTRIES_FILTER_ALL = "Todos os países";
export const COUNTRIES_INTEREST_TITLE = "Interesse por país";
export const COUNTRIES_INTEREST_NOTE = `Adições à sacola por 100 renderizações de pessoas prováveis. Só países com pelo menos ${MIN_HUMAN_RENDERS} renderizações de pessoas e contagem de sacola não mascarada. É interesse, não conversão: não há como ligar uma compra ao país da visita.`;
export const COUNTRIES_INTEREST_EMPTY = `Nenhum país com ${MIN_HUMAN_RENDERS} renderizações de pessoas e sacola visível no período.`;
export const COL_PERSON_RENDERS = "Renderizações de pessoas";
export const COL_ROBOT_RENDERS = "Renderizações de robôs";
export const COL_BAG_PER_100 = "Interesse (sacola por 100)";
export const COL_BAG_COUNT = "Na sacola";
export const COL_RANK = "Posição";

export const COL_CITIES = "Cidades";
export const COL_CITY = "Cidade";
export const COL_PERSON_GROUP = GROUP_LABEL[VisitorGroup.Person];
export const COL_ROBOT_AI_GROUP = "Robô e IA";
export const CITY_VIEW_BUTTON = "Ver cidades";
export const CITY_CLOSE_BUTTON = "Fechar";
export const CITY_UNKNOWN_LABEL = "Cidade desconhecida";
export const CITY_OTHER_LABEL = "Outras cidades";
export const cityTitleOf = (countryLabel: string) => `Cidades de ${countryLabel}`;
export const cityViewLabelOf = (countryLabel: string) => `Ver cidades de ${countryLabel}`;
export const CITY_EMPTY = "Sem dados de cidade";
export const CITY_DISABLED = "Contagem de cidade desligada";
export const citySinceOf = (day: string | null) =>
  day === null
    ? "Ainda não há contagem de cidade."
    : `Contagem de cidade desde ${day}. Pode diferir da tabela de países, que tem outro início e inclui linhas sem cidade.`;
export const CITY_ESTIMATE_NOTICE =
  "A cidade é uma estimativa pelo IP e costuma errar em celulares e VPN.";
export const CITY_NOTICES: readonly string[] = [
  "Os números são renderizações de páginas, não pessoas.",
  `Valores abaixo de ${SMALL_CELL_LIMIT} não são exibidos: as cidades pequenas são reunidas em "${CITY_OTHER_LABEL}" e a célula escondida aparece como "${NO_VALUE}", para não revelar visitas isoladas.`,
  "O total de uma linha só aparece quando nenhuma célula dela está mascarada.",
];
export const CITY_NOTICES_MORE: readonly string[] = [
  "A cidade de um robô é a do datacenter dele, não a do público.",
  "Não há interesse nem conversão por cidade. Os dias são UTC.",
];

export const UNKNOWN_TITLE = "O que você não vai saber por aqui";
export const UNKNOWN_ITEMS: readonly string[] = [
  "Visitantes únicos, retornos e tempo de visita: não há identificador sem consentimento.",
  "Que páginas uma pessoa viu antes de comprar: exigiria ligar a pessoa às visitas.",
  "Conversão por origem: só a participação nas visitas.",
  "Quem compra por país do visitante: o país do pedido é o do endereço de entrega.",
  "Tamanhos, cliques no WhatsApp, rolagem e erros de formulário: eventos do navegador dependem de consentimento.",
  "Termos de busca: não são guardados.",
  "A parcela real de robôs: o agente pode ser falsificado e não há verificação de IP.",
  "Cancelado ou expirado no pagamento: ainda não são separados.",
  "Dados de países ainda fechados: ficam em zero até a abertura.",
];

export const CLIENT_SAMPLE_LABEL = "apenas visitantes que aceitaram; não é o total";
export const CLIENT_TITLE = "Visitantes com consentimento";
export const CLIENT_NOTE = `Eventos do navegador de quem aceitou a medição: ${CLIENT_SAMPLE_LABEL}. Não se somam às renderizações do servidor e não há taxa de consentimento. Células abaixo de ${SMALL_CELL_LIMIT} aparecem como "${SMALL_CELL_TEXT}". Dias UTC.`;
export const CLIENT_OFF_TITLE = "Medição do navegador desligada";
export const CLIENT_OFF_TEXT =
  "A opção analytics_client_enabled está desligada: a loja não pede consentimento nem grava eventos do navegador. Só aparece o que foi gravado antes.";
export const clientSinceOf = (since: string | null) =>
  since ? `Eventos gravados desde ${since}.` : "Ainda não há eventos gravados.";
export const CLIENT_DAYS_TITLE = "Por dia";
export const CLIENT_PRODUCTS_TITLE = "Produtos: visualizações e cliques em adicionar à sacola";
export const CLIENT_COLLECTIONS_TITLE = "Coleções: visualizações";
export const COL_CLIENT_PRODUCT_VIEWS = "Visualizações de produto";
export const COL_CLIENT_COLLECTION_VIEWS = "Visualizações de coleção";
export const COL_CLIENT_ADD = "Cliques em adicionar à sacola";
export const COL_CLIENT_BAG_VIEWS = "Aberturas da sacola";
export const COL_CLIENT_VIEWS = "Visualizações";
export const COL_CLIENT_CLICKS_PAGE = "Cliques na página do produto";
export const COL_CLIENT_CLICKS_CARD = "Cliques no cartão";

export const OVERVIEW_TITLE = "Visão geral";
export const OVERVIEW_DESCRIPTION =
  "Resumo de cada análise da loja pública. Só contagens agregadas feitas pelo servidor: sem cookies, sem IP e sem identificar visitantes. Abra uma análise para ver o detalhe.";
export const OVERVIEW_OPEN = "Ver análise";
export const overviewOpenLabelOf = (title: string) => `Abrir ${title}`;
export const OVERVIEW_LOADING = "Carregando";
export const REPORT_LOADING = "Carregando análise";
export const OVERVIEW_TOP_COUNTRY = "País com mais pessoas";
export const OVERVIEW_TOP_SOURCE = "Origem principal";
export const OVERVIEW_TOP_ITEM = "Produto em destaque";
export const OVERVIEW_TOP_CRAWLED = "Tipo de página mais lido por robôs";
export const OVERVIEW_CLIENT_EVENTS = "Eventos registrados";
export const overviewItemHintOf = (paid: string, bag: string) => `${paid} pagos, ${bag} na sacola`;
