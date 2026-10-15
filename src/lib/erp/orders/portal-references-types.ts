/** A reference file of the order as the customer sees it. */
export type PortalReferenceFile = {
  id: string;
  title: string;
  note: string | null;
  /** Who attached it: the customer can only take back what they sent themselves. */
  source: "team" | "customer";
  mime: string;
  sizeBytes: number;
  createdAt: string;
  /** Short-lived signed links; `null` for a PDF (no picture) or when it could not be signed. */
  thumbUrl: string | null;
  displayUrl: string | null;
  /** The file itself, to open (the way to see a PDF). */
  fileUrl: string | null;
};

export type PortalReferenceLink = {
  id: string;
  title: string;
  url: string;
  note: string | null;
  source: "team" | "customer";
};

export type PortalReferences = {
  state: "ok";
  /** The order still takes references (the work has not started). */
  open: boolean;
  /** Files that still fit, of the 5 an order keeps. */
  remaining: number;
  linksRemaining: number;
  files: PortalReferenceFile[];
  links: PortalReferenceLink[];
};

export type PortalReferencesResult = PortalReferences | { state: "unavailable" };

export type PortalReferenceAnswer = {
  state: "ok" | "unavailable" | "closed" | "rate_limited" | "too_many" | "invalid" | "not_found";
};

/** What to tell the customer when something sent was not taken. */
export const portalReferenceFailure: Record<
  Exclude<PortalReferenceAnswer["state"], "ok">,
  string
> = {
  unavailable: "Este link não está mais disponível.",
  closed:
    "Já começamos a produzir, então não dá mais para mudar as referências por aqui. Fale com a gente.",
  rate_limited: "Muitos envios em pouco tempo. Tente de novo em alguns minutos.",
  too_many: "Já temos 5 arquivos. Para mandar mais, adicione um link com todos.",
  invalid: "Não foi possível usar o que você enviou. Confira o arquivo ou o endereço do link.",
  not_found: "Não encontramos o item. Recarregue a página e tente de novo.",
};

/** Files the customer can send at once. */
export const PORTAL_MAX_FILES_PER_SEND = 5;
