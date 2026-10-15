import type { Caller } from "@/lib/shared/auth/server-guards";
import { MEDIA_BUCKET } from "./index";
import { r2ServerStorage, readR2Config, wantsR2 } from "./r2-storage";
import { supabaseServerStorage } from "./supabase-storage";
import type { ServerStorage } from "./types";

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

export const mediaPublicStorage = (): ServerStorage | null => {
  if (!wantsR2()) return null;
  const config = readR2Config();
  return config ? r2ServerStorage(config) : null;
};
