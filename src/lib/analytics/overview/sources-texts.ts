import { SMALL_CELL_LIMIT } from "@/lib/analytics/overview/cells";

export const SOURCES_SCOPE_NOTE = "Só humanos prováveis; visitas internas ficam de fora.";
export const SOURCES_DIRECT_TITLE = "“Direto” está inflado.";
export const SOURCES_DIRECT_BODY =
  "Aplicativos e assistentes de IA costumam omitir a origem, e a visita cai em Direto.";
export const SOURCES_DIRECT_LINK = "Ver Tráfego";
export const SOURCES_CLASS_BARS_EMPTY = "Sem visitas por tipo de origem no período.";
export const SOURCES_CLASS_DATA_TITLE = "Dados por tipo de origem";
export const SOURCES_HOST_EMPTY_TITLE = "Nenhum site de origem";
export const SOURCES_HOST_EMPTY_BODY =
  "Quando alguém chegar por um link de outro site, ele aparece aqui.";
export const SOURCES_UTM_EMPTY_TITLE = "Nenhuma campanha com UTM";
export const SOURCES_UTM_EMPTY_BODY =
  "Marque os links que você divulga com utm_source e a campanha aparece aqui.";
export const SOURCES_EMPTY_TITLE = "Ainda sem origens";
export const SOURCES_EMPTY_BODY =
  "As origens aparecem quando chegarem visitas pela busca, por links ou por campanhas.";
export const SOURCES_EMPTY_LINK = "Ver Tráfego";
export const SOURCES_SHARE_HIDDEN_NOTE = `Participações não aparecem quando algum tipo tem menos de ${SMALL_CELL_LIMIT} visitas, para não revelar o valor.`;

export const sourcesDirectTotalText = (total: string) => `Esta tela soma ${total} humanos.`;
