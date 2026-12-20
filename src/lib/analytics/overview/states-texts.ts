export const ReportEmptyCause = {
  Empty: "empty",
  TrackingOff: "tracking-off",
  NoConsent: "no-consent",
  Filtered: "filtered",
} as const;

export type ReportEmptyCause = (typeof ReportEmptyCause)[keyof typeof ReportEmptyCause];

export type StateCopy = { title: string; description: string };

export const EMPTY_COPY: Record<ReportEmptyCause, StateCopy> = {
  [ReportEmptyCause.Empty]: {
    title: "Nada por aqui ainda",
    description: "Quando a loja tiver movimento neste período, ele aparece aqui.",
  },
  [ReportEmptyCause.TrackingOff]: {
    title: "A contagem está desligada",
    description: "A loja não está gravando novas visitas. O que já foi gravado continua aqui.",
  },
  [ReportEmptyCause.NoConsent]: {
    title: "Sem eventos do navegador ainda",
    description:
      "Só contamos quem aceitou a medição. Quando houver aceites, os eventos aparecem aqui.",
  },
  [ReportEmptyCause.Filtered]: {
    title: "Nenhum resultado",
    description: "Nada combina com esta busca ou filtro. Ajuste o termo ou limpe o filtro.",
  },
};

export const STATE_ERROR_TITLE = "Não foi possível carregar";
export const STATE_ERROR_DESCRIPTION =
  "Algo falhou ao buscar estes dados. Seus números continuam salvos.";
export const STATE_RETRY = "Tentar de novo";
export const STATE_RETRYING = "Buscando de novo";
export const STATE_LOADING_LABEL = "Carregando análise";
