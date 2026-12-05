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

export const MEDIA_BUCKET = "media";

export const mediaBrowserStorage = (): BrowserStorage => {
  const supabase = supabaseBrowserStorage(MEDIA_BUCKET);
  const r2 = r2BrowserStorage();
  return {
    upload: (target, body, contentType) =>
      (target.url ? r2 : supabase).upload(target, body, contentType),
  };
};
