import type { SupabaseClient } from "@supabase/supabase-js";

import { getSupabaseBrowserClient } from "@/lib/shared/supabase/client";

import type { BrowserStorage, ServerStorage, UploadTarget } from "./types";

/** The only file that knows Supabase Storage: the rest of the app uses `./types`. */

export const supabaseServerStorage = (client: SupabaseClient, bucket: string): ServerStorage => ({
  async createUploadTarget(path) {
    const { data, error } = await client.storage.from(bucket).createSignedUploadUrl(path);
    if (error || !data) {
      console.error("[storage] signed upload failed:", error?.message);
      return null;
    }
    return { path: data.path, token: data.token };
  },

  async signUrls(paths, seconds, downloadName) {
    const keys = [...new Set(paths.filter((key): key is string => !!key))];
    const urls = new Map<string, string>();
    if (keys.length === 0) return urls;

    const { data, error } = await client.storage
      .from(bucket)
      .createSignedUrls(keys, seconds, downloadName ? { download: downloadName } : undefined);
    if (error) {
      console.error("[storage] signing failed:", error.message);
      return urls;
    }
    for (const item of data) {
      if (item.path && item.signedUrl && !item.error) urls.set(item.path, item.signedUrl);
    }
    return urls;
  },

  async stat(path) {
    const { data, error } = await client.storage.from(bucket).info(path);
    if (error || !data) return null;
    return { size: Number(data.size ?? 0), contentType: data.contentType ?? null };
  },

  async download(path) {
    const { data, error } = await client.storage.from(bucket).download(path);
    return error ? null : data;
  },

  async readRange(path, start, end) {
    const { data, error } = await client.storage.from(bucket).download(path);
    if (error || !data) return null;
    return new Uint8Array(await data.slice(start, end + 1).arrayBuffer());
  },

  async remove(paths) {
    const keys = paths.filter((key): key is string => !!key);
    if (keys.length === 0) return { ok: true };
    const { error } = await client.storage.from(bucket).remove(keys);
    if (error) {
      console.error("[storage] removal failed:", error.message);
      return { ok: false, message: "Não foi possível remover os arquivos do armazenamento." };
    }
    return { ok: true };
  },
});

export const supabaseBrowserStorage = (bucket: string): BrowserStorage => ({
  async upload(target: UploadTarget, body, contentType) {
    const { error } = await getSupabaseBrowserClient()
      .storage.from(bucket)
      .uploadToSignedUrl(target.path, target.token, body, { contentType });
    return !error;
  },
});
