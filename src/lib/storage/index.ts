import type { Caller } from "@/lib/auth/server-guards";

import { supabaseBrowserStorage, supabaseServerStorage } from "./supabase-storage";
import type { BrowserStorage, ServerStorage } from "./types";

export type { BrowserStorage, ServerStorage, StorageResult, UploadTarget } from "./types";

/**
 * The single place that picks the storage provider. To move to another one, implement
 * `ServerStorage` / `BrowserStorage` for it and return it from the two functions below.
 */
const MEDIA_BUCKET = "media";

/** Storage of the media library (images and documents), for server code. */
export const mediaServerStorage = (caller: Caller): ServerStorage =>
  supabaseServerStorage(caller.supabase, MEDIA_BUCKET);

/** Storage of the media library, for browser code. */
export const mediaBrowserStorage = (): BrowserStorage => supabaseBrowserStorage(MEDIA_BUCKET);
