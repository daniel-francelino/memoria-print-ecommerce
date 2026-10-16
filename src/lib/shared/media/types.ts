import type { UploadTarget } from "@/lib/shared/storage";
import type { ValueOf } from "@/lib/shared/enums";

export const ImageRole = {
  Primary: "primary",
  Gallery: "gallery",
} as const;
export type ImageRole = ValueOf<typeof ImageRole>;

export const UploadStatus = {
  Queued: "queued",
  Uploading: "uploading",
  Done: "done",
  Failed: "failed",
} as const;
export type UploadStatus = ValueOf<typeof UploadStatus>;

export const UploadSessionStatus = {
  Pending: "pending",
  Confirmed: "confirmed",
  Rejected: "rejected",
  Expired: "expired",
} as const;
export type UploadSessionStatus = ValueOf<typeof UploadSessionStatus>;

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

export type MediaVersionInfo = {
  id: string;
  versionNumber: number;
  mime: string;
  sizeBytes: number;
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
  version: MediaVersionInfo | null;
};

export type MediaUsage = { kind: UsageKind; refId: string; label: string };

export type MediaDetail = {
  item: MediaItem;
  versions: MediaVersionInfo[];
  usages: MediaUsage[];
  originalUrl: string | null;
};

export type GalleryImage = {
  versionId: string;
  assetId: string;
  title: string;
  role: ImageRole;
  alt: string;
  caption: string;
  width: number | null;
  height: number | null;
  thumbUrl: string | null;
  displayUrl: string | null;
};

export type SingleImage = {
  versionId: string;
  assetId: string;
  title: string;
  alt: string;
  thumbUrl: string | null;
  displayUrl: string | null;
};

export type UploadTicket = {
  sessionId: string;
  uploads: {
    original: UploadTarget;
    thumb?: UploadTarget;
    display?: UploadTarget;
  };
};

export type UploadOutcome = {
  assetId: string;
  versionId: string;
  reused: boolean;
  title?: string | undefined;
};

export type StorageUsage = {
  usedBytes: number;
  reservedBytes: number;
  limitBytes: number;
  files: number;
};

export type StorageAudit = {
  bucketBytes: number;
  bucketObjects: number;
  libraryBytes: number;
  orphans: { objects: number; bytes: number };
  missing: { files: number; bytes: number };
  missingCopies: number;
  truncated: boolean;
};

export type MediaFolder = {
  id: string;
  parentId: string | null;
  name: string;
  assetCount: number;
};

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

export const isDocumentVersion = (version: { mime: string } | null | undefined) =>
  version?.mime === "application/pdf";
