import type { ValueOf } from "@/lib/enums";

/** Types of virtual folders and share links (see docs/partilha-multimedia.md). */

export type VirtualFolder = {
  id: string;
  name: string;
  note: string | null;
  /** When it disappears; `null` keeps it forever. */
  expiresAt: string | null;
  createdAt: string;
  /** Active files in it. */
  assetCount: number;
};

export const ShareKind = {
  Asset: "asset",
  Folder: "folder",
  VirtualFolder: "virtual_folder",
} as const;
export type ShareKind = ValueOf<typeof ShareKind>;
export const ShareStatus = {
  Active: "active",
  Revoked: "revoked",
  TargetDeleted: "target_deleted",
} as const;
export type ShareStatus = ValueOf<typeof ShareStatus>;

/** A share link as the backoffice lists it. */
export type ShareSummary = {
  id: string;
  /** The secret code in the address; only people with `media.share` ever see it. */
  token: string;
  label: string;
  message: string | null;
  kind: ShareKind | null;
  targetName: string | null;
  includeSubfolders: boolean;
  allowDownload: boolean;
  expiresAt: string | null;
  hasPassword: boolean;
  maxDownloads: number | null;
  downloadCount: number;
  views: number;
  status: ShareStatus;
  createdAt: string;
  lastAccessedAt: string | null;
};

/** What a link can be used for right now, from its status, expiry and download limit. */
export const ShareState = {
  Active: "active",
  Expired: "expired",
  Exhausted: "exhausted",
  Revoked: "revoked",
  Unavailable: "unavailable",
} as const;
export type ShareState = ValueOf<typeof ShareState>;

export const shareStateOf = (share: ShareSummary, now = Date.now()): ShareState => {
  if (share.status === ShareStatus.Revoked) return ShareState.Revoked;
  if (share.status === ShareStatus.TargetDeleted) return ShareState.Unavailable;
  if (share.expiresAt && new Date(share.expiresAt).getTime() <= now) return ShareState.Expired;
  if (share.maxDownloads !== null && share.downloadCount >= share.maxDownloads)
    return ShareState.Exhausted;
  return ShareState.Active;
};

export const shareStateLabels: Record<ShareState, string> = {
  [ShareState.Active]: "Ativa",
  [ShareState.Expired]: "Expirada",
  [ShareState.Exhausted]: "Limite atingido",
  [ShareState.Revoked]: "Revogada",
  [ShareState.Unavailable]: "Conteúdo removido",
};

export const shareKindLabels: Record<ShareKind, string> = {
  [ShareKind.Asset]: "Ficheiro",
  [ShareKind.Folder]: "Pasta",
  [ShareKind.VirtualFolder]: "Pasta virtual",
};

/** Something with an active link right now (for the "Partilhada" badges). */
export type ShareTarget = {
  kind: ShareKind;
  id: string;
  includeSubfolders: boolean;
  expiresAt: string | null;
};

/** The address people open. */
export const shareUrlOf = (origin: string, token: string) => `${origin}/s/${token}`;

// Public side -----------------------------------------------------------------------------------

/** Why a link cannot be used (or `ok`). Mirrors what the database answers. */
export const PublicShareState = {
  Ok: "ok",
  NotFound: "not_found",
  Revoked: "revoked",
  Unavailable: "unavailable",
  Expired: "expired",
  Locked: "locked",
  Exhausted: "exhausted",
  PasswordRequired: "password_required",
  PasswordWrong: "password_wrong",
  DownloadDisabled: "download_disabled",
  Unconfigured: "unconfigured",
} as const;
export type PublicShareState = ValueOf<typeof PublicShareState>;

export const publicStateMessages: Record<
  Exclude<PublicShareState, "ok" | "password_required" | "password_wrong" | "download_disabled">,
  { title: string; text: string }
> = {
  not_found: {
    title: "Ligação não encontrada",
    text: "Confirme o endereço que recebeu. Pode também ter sido retirada.",
  },
  revoked: {
    title: "Ligação retirada",
    text: "Quem a partilhou deixou de a disponibilizar. Peça uma nova, se precisar.",
  },
  unavailable: {
    title: "Conteúdo indisponível",
    text: "O que estava partilhado já não existe. Peça uma nova ligação.",
  },
  expired: {
    title: "Esta ligação expirou",
    text: "Peça a quem a partilhou uma ligação nova.",
  },
  locked: {
    title: "Ligação bloqueada por agora",
    text: "Houve demasiadas tentativas com a palavra-passe. Tente de novo dentro de 15 minutos.",
  },
  exhausted: {
    title: "Limite de descargas atingido",
    text: "Esta ligação já foi usada o número de vezes permitido. Peça uma nova.",
  },
  unconfigured: {
    title: "Partilha indisponível",
    text: "Esta ligação não pode ser aberta neste momento. Tente mais tarde.",
  },
};

export type PublicShareFile = {
  assetId: string;
  title: string;
  /** What the file is called when downloaded. */
  fileName: string;
  mime: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  createdAt: string;
  /** Short-lived link to a small picture, when there is one. */
  thumbUrl: string | null;
};

export type PublicShareView = {
  kind: ShareKind;
  name: string;
  message: string | null;
  allowDownload: boolean;
  expiresAt: string | null;
  hasPassword: boolean;
  maxDownloads: number | null;
  downloadCount: number;
  /** Shared folder down to the open one (shared folders only). */
  trail: { id: string; name: string }[];
  folders: { id: string; name: string }[];
  files: PublicShareFile[];
  truncated: boolean;
};

// Virtual folder duration ----------------------------------------------------------------------

export const EXPIRY_CHOICES = [
  { value: "never", label: "Manter sempre" },
  { value: "7", label: "Apagar a pasta ao fim de 7 dias" },
  { value: "30", label: "Apagar a pasta ao fim de 30 dias" },
  { value: "90", label: "Apagar a pasta ao fim de 90 dias" },
] as const;

/** The two fields of the choice, ready for the server (`days` only when it expires). */
export const expiryFields = (choice: string) =>
  choice === "never" || choice === "keep"
    ? { mode: choice as "never" | "keep" }
    : { mode: "days" as const, days: Number(choice) };
