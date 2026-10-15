import { AwsClient } from "aws4fetch";

import type { Caller } from "@/lib/shared/auth/server-guards";

import { readR2Config, wantsR2 } from "./r2-storage";
import type { StorageResult } from "./types";

/**
 * The public space of the site (docs/cms-site.md, section 9.1): where the web copies of published
 * images live, readable by anyone, apart from the private `media` bucket. Only the server writes
 * here, and only copies the CMS decided to publish. Files are named by their content, so they never
 * change and can be cached for a year.
 *
 *   - Supabase Storage: the public bucket `site-media` (created by the migration), written with the
 *     caller's session (the bucket's policies require `media.publish`).
 *   - Cloudflare R2: a bucket of its own (`R2_PUBLIC_BUCKET`, same account and token as the private
 *     one) served from a custom domain (`SITE_MEDIA_BASE_URL`, e.g. https://media.memoriaprint.pt).
 */
export interface PublicStorage {
  put(key: string, body: Blob, contentType: string): Promise<StorageResult>;
  remove(keys: string[]): Promise<StorageResult>;
  urlOf(key: string): string;
}

export const SITE_MEDIA_BUCKET = "site-media";
const CACHE_SECONDS = 31_536_000;

const readEnv = (name: string): string | undefined => {
  const value = typeof process !== "undefined" ? process.env[name] : undefined;
  return value && value.trim() !== "" ? value.trim() : undefined;
};

const encodeKey = (key: string) => key.split("/").map(encodeURIComponent).join("/");

const r2PublicStorage = (): PublicStorage | string => {
  const config = readR2Config();
  const bucket = readEnv("R2_PUBLIC_BUCKET");
  const base = readEnv("SITE_MEDIA_BASE_URL")?.replace(/\/+$/, "");
  if (!config || !bucket || !base) {
    return "Para publicar imagens com o R2 faltam R2_PUBLIC_BUCKET e SITE_MEDIA_BASE_URL nas configurações do servidor.";
  }
  if (!base.startsWith("https://")) return "SITE_MEDIA_BASE_URL precisa começar com https://.";
  const client = new AwsClient({
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    service: "s3",
    region: "auto",
  });
  const objectUrl = (key: string) => `${config.endpoint}/${bucket}/${encodeKey(key)}`;
  return {
    async put(key, body, contentType) {
      try {
        const response = await client.fetch(objectUrl(key), {
          method: "PUT",
          body,
          headers: {
            "Content-Type": contentType,
            "Cache-Control": `public, max-age=${CACHE_SECONDS}, immutable`,
          },
        });
        return response.ok
          ? { ok: true }
          : { ok: false, message: `O espaço público recusou o arquivo (${response.status}).` };
      } catch {
        return { ok: false, message: "Não foi possível enviar o arquivo para o espaço público." };
      }
    },
    async remove(keys) {
      const results = await Promise.all(
        keys.map(async (key) => {
          try {
            const response = await client.fetch(objectUrl(key), { method: "DELETE" });
            return response.ok || response.status === 404;
          } catch {
            return false;
          }
        }),
      );
      return results.every(Boolean)
        ? { ok: true }
        : { ok: false, message: "Alguns arquivos não puderam ser retirados do espaço público." };
    },
    urlOf: (key) => `${base}/${encodeKey(key)}`,
  };
};

const supabasePublicStorage = (caller: Caller): PublicStorage => {
  const bucket = caller.supabase.storage.from(SITE_MEDIA_BUCKET);
  return {
    async put(key, body, contentType) {
      const { error } = await bucket.upload(key, body, {
        contentType,
        cacheControl: String(CACHE_SECONDS),
        upsert: true,
      });
      return error
        ? { ok: false, message: "Não foi possível enviar o arquivo para o espaço público." }
        : { ok: true };
    },
    async remove(keys) {
      if (keys.length === 0) return { ok: true };
      const { error } = await bucket.remove(keys);
      return error
        ? { ok: false, message: "Alguns arquivos não puderam ser retirados do espaço público." }
        : { ok: true };
    },
    urlOf: (key) => bucket.getPublicUrl(key).data.publicUrl,
  };
};

/** The public space for the configured provider, or a message saying what is missing. */
export const sitePublicStorage = (caller: Caller): PublicStorage | string =>
  wantsR2() ? r2PublicStorage() : supabasePublicStorage(caller);
