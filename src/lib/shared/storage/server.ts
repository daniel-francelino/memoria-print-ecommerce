import type { Caller } from "@/lib/shared/auth/server-guards";

import { MEDIA_BUCKET } from "./index";
import { r2ServerStorage, readR2Config, wantsR2 } from "./r2-storage";
import { supabaseServerStorage } from "./supabase-storage";
import type { ServerStorage } from "./types";

/**
 * The single place that picks the storage provider on the server. `STORAGE_PROVIDER=r2` (with the
 * `R2_*` settings) keeps files in Cloudflare R2; anything else keeps using Supabase Storage. To
 * move to another provider, implement `ServerStorage` / `BrowserStorage` for it and return it here
 * and in `./index.ts`. See docs/armazenamento-r2.md.
 */

/** Storage of the media library, with the caller's own permissions where the provider has them. */
export const mediaServerStorage = (caller: Caller): ServerStorage => {
  if (wantsR2()) {
    const config = readR2Config();
    if (!config)
      throw new Error(
        "STORAGE_PROVIDER=r2 needs R2_ENDPOINT (or R2_ACCOUNT_ID), R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_BUCKET.",
      );
    return r2ServerStorage(config);
  }
  return supabaseServerStorage(caller.supabase, MEDIA_BUCKET);
};

/**
 * Storage for people without a session (shared links). Only providers that sign with the app's own
 * credentials can serve them, so this is `null` unless R2 is configured. Callers must have
 * validated a share before signing anything.
 */
export const mediaPublicStorage = (): ServerStorage | null => {
  if (!wantsR2()) return null;
  const config = readR2Config();
  return config ? r2ServerStorage(config) : null;
};
