export const ArtState = {
  Draft: "draft",
  Awaiting: "awaiting",
  Approved: "approved",
  AdjustmentsRequested: "adjustments_requested",
  Superseded: "superseded",
} as const;
export type ArtState = (typeof ArtState)[keyof typeof ArtState];

export const artStateLabels: Record<ArtState, string> = {
  [ArtState.Draft]: "Ainda não enviada",
  [ArtState.Awaiting]: "Aguardando o cliente",
  [ArtState.Approved]: "Aprovada",
  [ArtState.AdjustmentsRequested]: "Ajustes pedidos",
  [ArtState.Superseded]: "Substituída",
};

export type StaffArtVersion = {
  id: string;
  itemId: string;
  number: number;
  state: ArtState;
  createdAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
  source: "portal" | "team" | null;
  message: string | null;
  mime: string;
  fileName: string | null;
  thumbUrl: string | null;
  displayUrl: string | null;
};

export type PortalArtVersion = {
  id: string;
  number: number;
  state: ArtState;
  createdAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
  source: "portal" | "team" | null;
  mime: string;
  displayUrl: string | null;
  thumbUrl: string | null;
  fileUrl: string | null;
};

export type PortalArtLine = {
  itemId: string;
  lineNo: number;
  name: string;
  description: string;
  pending: boolean;
  open: boolean;
  versions: PortalArtVersion[];
};

export type PortalArtResult = { state: "ok"; lines: PortalArtLine[] } | { state: "unavailable" };

export type PortalArtAnswer = {
  state: "ok" | "unavailable" | "superseded" | "already_answered" | "invalid" | "name_required";
};

export const portalArtFailure: Record<Exclude<PortalArtAnswer["state"], "ok">, string> = {
  unavailable: "Não foi possível registrar a resposta. Fale com a gente por WhatsApp.",
  superseded: "A arte foi atualizada. Recarregue a página para ver a versão atual.",
  already_answered: "Esta arte já foi respondida.",
  invalid: "Conte o que você gostaria de ajustar, em até 2.000 caracteres.",
  name_required: "Conte como podemos te chamar.",
};
