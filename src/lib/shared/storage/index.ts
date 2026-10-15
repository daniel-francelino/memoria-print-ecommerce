import { r2BrowserStorage } from "./r2-storage";
import { supabaseBrowserStorage } from "./supabase-storage";
import type { BrowserStorage } from "./types";

export type {
  BrowserStorage,
  ObjectInfo,
  ServerStorage,
  StorageResult,
  UploadTarget,
} from "./types";

/**
 * Browser side of the storage layer (server side: `./server.ts`, which also picks the provider).
 * A target issued with an address is uploaded to it directly (R2); any other goes through
 * Supabase Storage. The browser never needs to know which provider is configured.
 */
export const MEDIA_BUCKET = "media";

/** Storage of the media library, for browser code. */
export const mediaBrowserStorage = (): BrowserStorage => {
  const supabase = supabaseBrowserStorage(MEDIA_BUCKET);
  const r2 = r2BrowserStorage();
  return {
    upload: (target, body, contentType) =>
      (target.url ? r2 : supabase).upload(target, body, contentType),
  };
};
