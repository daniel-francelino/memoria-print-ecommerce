import type { FileSource } from "@/lib/erp/orders/attachments-types";

export type PortalReferenceFile = {
  id: string;
  title: string;
  note: string | null;
  source: FileSource;
  mime: string;
  sizeBytes: number;
  createdAt: string;
  thumbUrl: string | null;
  displayUrl: string | null;
  fileUrl: string | null;
};

export type PortalReferenceLink = {
  id: string;
  title: string;
  url: string;
  note: string | null;
  source: FileSource;
};

export type PortalReferences = {
  state: "ok";
  open: boolean;
  remaining: number;
  linksRemaining: number;
  files: PortalReferenceFile[];
  links: PortalReferenceLink[];
};

export type PortalReferencesResult = PortalReferences | { state: "unavailable" };

export type PortalReferenceAnswer = {
  state: "ok" | "unavailable" | "closed" | "rate_limited" | "too_many" | "invalid" | "not_found";
};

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

export const PORTAL_MAX_FILES_PER_SEND = 5;
