import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { logError } from "@/lib/shared/logger";
import { MEDIA_BUCKET } from "@/lib/shared/storage";
import { r2ServerStorage, readR2Config, wantsR2 } from "@/lib/shared/storage/r2-storage";
import { supabaseServerStorage } from "@/lib/shared/storage/supabase-storage";
import type { ServerStorage } from "@/lib/shared/storage/types";
import {
  SERVICE_ROLE_KEY_ENV,
  SERVICE_URL_ENV,
  SERVICE_URL_FALLBACK_ENV,
  readProcessEnv,
} from "@/lib/shared/supabase/service.server";
import type { SupportMime } from "@/lib/site/support/support-types";

const LOG_TAG = "support-storage";
const UNAVAILABLE_REASON = "storage_unavailable";
const PUT_FAILED_REASON = "put_failed";
const PUBLIC_BUCKET_ENV = "R2_PUBLIC_BUCKET";

export type SupportStorage = {
  storage: ServerStorage;
  put: (path: string, bytes: Uint8Array, mime: SupportMime) => Promise<boolean>;
};

const blobOf = (bytes: Uint8Array, mime: SupportMime) =>
  new Blob([new Uint8Array(bytes)], { type: mime });

const r2Storage = (): SupportStorage | null => {
  const config = readR2Config();
  if (!config || config.bucket === readProcessEnv(PUBLIC_BUCKET_ENV)) return null;
  const storage = r2ServerStorage(config);
  return {
    storage,
    put: async (path, bytes, mime) => {
      const target = await storage.createUploadTarget(path, mime);
      if (!target?.url) return false;
      try {
        const response = await fetch(target.url, {
          method: "PUT",
          body: blobOf(bytes, mime),
          headers: { "Content-Type": mime },
        });
        return response.ok;
      } catch {
        logError(LOG_TAG, PUT_FAILED_REASON);
        return false;
      }
    },
  };
};

let serviceClient: SupabaseClient | null = null;

const serviceStorageClient = (): SupabaseClient | null => {
  if (serviceClient) return serviceClient;
  const url = readProcessEnv(SERVICE_URL_ENV) ?? readProcessEnv(SERVICE_URL_FALLBACK_ENV);
  const key = readProcessEnv(SERVICE_ROLE_KEY_ENV);
  if (!url || !key) return null;
  serviceClient = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return serviceClient;
};

const supabaseStorage = (): SupportStorage | null => {
  const client = serviceStorageClient();
  if (!client) return null;
  return {
    storage: supabaseServerStorage(client, MEDIA_BUCKET),
    put: async (path, bytes, mime) => {
      try {
        const { error } = await client.storage
          .from(MEDIA_BUCKET)
          .upload(path, blobOf(bytes, mime), { contentType: mime, upsert: false });
        return !error;
      } catch {
        logError(LOG_TAG, PUT_FAILED_REASON);
        return false;
      }
    },
  };
};

export const supportStorage = (): SupportStorage | null => {
  const storage = wantsR2() ? r2Storage() : supabaseStorage();
  if (!storage) logError(LOG_TAG, UNAVAILABLE_REASON);
  return storage;
};
