/** Upload rules, in one place (see docs/biblioteca-multimedia.md). Checked on client and server. */
export const IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type ImageMime = (typeof IMAGE_MIME_TYPES)[number];

export const MAX_FILE_BYTES = 20 * 1024 * 1024;
export const MAX_PIXELS = 40_000_000;
export const MAX_FILES_PER_UPLOAD = 10;
export const MAX_PRODUCT_IMAGES = 10;

/** Total editorial storage allowed, and uploads a person may start per day. */
export const QUOTA_BYTES = 5 * 1024 * 1024 * 1024;
export const MAX_SESSIONS_PER_DAY = 200;

/** Lifetime of the signed links used to show editorial images (seconds). */
export const SIGNED_URL_SECONDS = 3600;

export const isImageMime = (mime: string): mime is ImageMime =>
  (IMAGE_MIME_TYPES as readonly string[]).includes(mime);

export const formatBytes = (bytes: number) => {
  if (bytes < 1000) return `${bytes} B`;
  if (bytes < 1_000_000) return `${(bytes / 1000).toFixed(0)} KB`;
  return `${(bytes / 1_000_000).toFixed(1).replace(".", ",")} MB`;
};
