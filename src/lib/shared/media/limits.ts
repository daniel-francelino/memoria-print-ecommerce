import type { ValueOf } from "@/lib/shared/enums";

/** Upload rules, in one place (see docs/biblioteca-multimedia.md). Checked on client and server. */
export const IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type ImageMime = (typeof IMAGE_MIME_TYPES)[number];

/** Documents (for example print-ready PDFs) live in the library next to the images. */
export const DOCUMENT_MIME_TYPES = ["application/pdf"] as const;
export type DocumentMime = (typeof DOCUMENT_MIME_TYPES)[number];

export const MEDIA_MIME_TYPES = [...IMAGE_MIME_TYPES, ...DOCUMENT_MIME_TYPES] as const;
export type MediaMime = (typeof MEDIA_MIME_TYPES)[number];

export const MAX_FILE_BYTES = 50 * 1024 * 1024;
/** Print-ready PDFs are heavier than web images. */
export const MAX_DOCUMENT_BYTES = 50 * 1024 * 1024;
/** Each smaller copy (thumbnail, display) of an image; the bucket may not enforce this. */
export const MAX_DERIVATIVE_BYTES = 2 * 1024 * 1024;
export const MAX_PIXELS = 40_000_000;
export const MAX_FILES_PER_UPLOAD = 10;
export const MAX_PRODUCT_IMAGES = 10;

/** Largest `.zip` the browser builds (it is kept in memory); bigger ones are downloaded in parts. */
export const MAX_ZIP_FILES = 100;
export const MAX_ZIP_BYTES = 500 * 1024 * 1024;

/** Total storage allowed (10 GB, the R2 free tier), and uploads a person may start per day. */
export const QUOTA_BYTES = 10_000_000_000;
/** From this share of the limit the library warns, and then alerts. */
export const QUOTA_WARN_RATIO = 0.8;
export const QUOTA_ALERT_RATIO = 0.95;
export const MAX_SESSIONS_PER_DAY = 200;

/** Lifetime of the signed links used to show editorial images (seconds). */
export const SIGNED_URL_SECONDS = 3600;

export const isImageMime = (mime: string): mime is ImageMime =>
  (IMAGE_MIME_TYPES as readonly string[]).includes(mime);

export const isDocumentMime = (mime: string): mime is DocumentMime =>
  (DOCUMENT_MIME_TYPES as readonly string[]).includes(mime);

export const isMediaMime = (mime: string): mime is MediaMime =>
  (MEDIA_MIME_TYPES as readonly string[]).includes(mime);

/** Size limit of a file of this type. */
export const maxBytesFor = (mime: string) =>
  isDocumentMime(mime) ? MAX_DOCUMENT_BYTES : MAX_FILE_BYTES;

/** What the library can be filtered by. */
export const MediaKind = {
  Image: "image",
  Document: "document",
} as const;
export type MediaKind = ValueOf<typeof MediaKind>;

/** The file types that belong to these kinds. */
export const mimesForKinds = (kinds: readonly MediaKind[]): string[] => [
  ...(kinds.includes(MediaKind.Image) ? IMAGE_MIME_TYPES : []),
  ...(kinds.includes(MediaKind.Document) ? DOCUMENT_MIME_TYPES : []),
];

export const formatBytes = (bytes: number) => {
  if (bytes < 1000) return `${bytes} B`;
  if (bytes < 1_000_000) return `${(bytes / 1000).toFixed(0)} KB`;
  if (bytes >= 1_000_000_000) return `${(bytes / 1_000_000_000).toFixed(2).replace(".", ",")} GB`;
  return `${(bytes / 1_000_000).toFixed(1).replace(".", ",")} MB`;
};
