import type { UploadTarget } from "@/lib/shared/storage";

import type { ValueOf } from "@/lib/shared/enums";
export const MediaStatus = {
  Active: "active",
  Archived: "archived",
  Deleting: "deleting",
} as const;
export type MediaStatus = ValueOf<typeof MediaStatus>;
export const UsageKind = {
  Product: "product",
  Collection: "collection",
  Variant: "variant",
} as const;
export type UsageKind = ValueOf<typeof UsageKind>;

export const mediaStatusLabels: Record<MediaStatus, string> = {
  [MediaStatus.Active]: "Ativo",
  [MediaStatus.Archived]: "Arquivado",
  [MediaStatus.Deleting]: "Excluindo",
};

export const usageKindLabels: Record<UsageKind, string> = {
  [UsageKind.Product]: "Produto",
  [UsageKind.Collection]: "Coleção (capa)",
  [UsageKind.Variant]: "Variação",
};

/** The binary of a file. URLs are temporary (signed) and never part of the identity. */
export type MediaVersionInfo = {
  id: string;
  versionNumber: number;
  mime: string;
  sizeBytes: number;
  /** Pixels; `null` for documents. */
  width: number | null;
  height: number | null;
  originalName: string | null;
  createdAt: string;
  thumbUrl: string | null;
  displayUrl: string | null;
};

export type MediaItem = {
  id: string;
  title: string;
  status: MediaStatus;
  tags: string[];
  createdAt: string;
  /** Latest version; `null` only if the asset has none. */
  version: MediaVersionInfo | null;
};

export type MediaUsage = { kind: UsageKind; refId: string; label: string };

export type MediaDetail = {
  item: MediaItem;
  versions: MediaVersionInfo[];
  usages: MediaUsage[];
  /** Short-lived link to download the original. */
  originalUrl: string | null;
};

/** One image of a product gallery. */
export type GalleryImage = {
  versionId: string;
  assetId: string;
  title: string;
  role: "primary" | "gallery";
  alt: string;
  caption: string;
  width: number | null;
  height: number | null;
  thumbUrl: string | null;
  displayUrl: string | null;
};

/** The single image of a collection cover or a variation. */
export type SingleImage = {
  versionId: string;
  assetId: string;
  title: string;
  alt: string;
  thumbUrl: string | null;
  displayUrl: string | null;
};

/** What the browser needs to upload one file straight to the private bucket. */
export type UploadTicket = {
  sessionId: string;
  uploads: {
    original: UploadTarget;
    /** Smaller copies exist for images only. */
    thumb?: UploadTarget;
    display?: UploadTarget;
  };
};

export type UploadOutcome = {
  assetId: string;
  versionId: string;
  reused: boolean;
  /** Title it was saved with: the file name, numbered when that name was already taken. */
  title?: string | undefined;
};

export type StorageUsage = {
  /** Files in the library, with their smaller copies. */
  usedBytes: number;
  /** Space promised to uploads still in progress; it counts for new uploads, not as used. */
  reservedBytes: number;
  limitBytes: number;
  files: number;
};

/** The bucket compared with the database (see `auditStorage`). */
export type StorageAudit = {
  /** What the bucket really holds. */
  bucketBytes: number;
  bucketObjects: number;
  /** What the library says it holds (the figure shown and limited). */
  libraryBytes: number;
  /** Objects in the bucket that nothing in the library points to. */
  orphans: { objects: number; bytes: number };
  /** Files of the library whose original is not in the bucket. */
  missing: { files: number; bytes: number };
  /** Files whose thumbnail or display copy is not in the bucket. */
  missingCopies: number;
  /** The listing was cut short: the totals are a lower bound. */
  truncated: boolean;
};

export type MediaFolder = {
  id: string;
  parentId: string | null;
  name: string;
  /** Files directly inside this folder. */
  assetCount: number;
};

/** "Praias / Algarve" for a folder, from the flat list. */
export const folderPath = (folders: MediaFolder[], id: string | null): string => {
  const names: string[] = [];
  let current = id ? folders.find((folder) => folder.id === id) : undefined;
  let guard = 0;
  while (current && guard < 5) {
    names.unshift(current.name);
    current = current.parentId
      ? folders.find((folder) => folder.id === current?.parentId)
      : undefined;
    guard += 1;
  }
  return names.join(" / ");
};

/** The open folder and its ancestors, root first (for a breadcrumb). */
export const folderTrail = (folders: MediaFolder[], current: MediaFolder | undefined) => {
  const trail: MediaFolder[] = [];
  let node = current;
  let guard = 0;
  while (node && guard < 5) {
    trail.unshift(node);
    node = node.parentId ? folders.find((folder) => folder.id === node?.parentId) : undefined;
    guard += 1;
  }
  return trail;
};

/** Whether a version is a document (PDF) rather than an image. */
export const isDocumentVersion = (version: { mime: string } | null | undefined) =>
  version?.mime === "application/pdf";
