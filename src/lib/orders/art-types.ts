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

/** A version of the art of a line as the team sees it. */
export type StaffArtVersion = {
  id: string;
  itemId: string;
  number: number;
  state: ArtState;
  createdAt: string;
  decidedAt: string | null;
  /** Name the customer typed; `null` when the team decided for them. */
  decidedBy: string | null;
  source: "portal" | "team" | null;
  message: string | null;
  mime: string;
  fileName: string | null;
  thumbUrl: string | null;
  displayUrl: string | null;
};

/** A version of the art as the customer sees it. */
export type PortalArtVersion = {
  id: string;
  number: number;
  state: ArtState;
  createdAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
  source: "portal" | "team" | null;
  mime: string;
  /** Picture to show on the page; `null` for a PDF. */
  displayUrl: string | null;
  thumbUrl: string | null;
  /** The file itself, to open (the way to see a PDF). */
  fileUrl: string | null;
};

export type PortalArtLine = {
  itemId: string;
  lineNo: number;
  name: string;
  description: string;
  /** The customer has to decide on the latest version. */
  pending: boolean;
  /** The order still takes decisions (it is not finished or cancelled). */
  open: boolean;
  /** Newest first. */
  versions: PortalArtVersion[];
};

export type PortalArtResult = { state: "ok"; lines: PortalArtLine[] } | { state: "unavailable" };

export type PortalArtAnswer = {
  state: "ok" | "unavailable" | "superseded" | "already_answered" | "invalid" | "name_required";
};

/** What to tell the customer when the decision was not taken. */
export const portalArtFailure: Record<Exclude<PortalArtAnswer["state"], "ok">, string> = {
  unavailable: "Não foi possível registrar a resposta. Fale com a gente por WhatsApp.",
  superseded: "A arte foi atualizada. Recarregue a página para ver a versão atual.",
  already_answered: "Esta arte já foi respondida.",
  invalid: "Conte o que você gostaria de ajustar, em até 2.000 caracteres.",
  name_required: "Conte como podemos te chamar.",
};
