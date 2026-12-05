import { AwsClient } from "aws4fetch";
import type { BrowserStorage, ServerStorage, StorageListing, UploadTarget } from "./types";
import { logError } from "@/lib/shared/logger";

export type R2Config = {
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
};

const readEnv = (name: string): string | undefined => {
  const value = typeof process !== "undefined" ? process.env[name] : undefined;
  return value && value.trim() !== "" ? value.trim() : undefined;
};

export const readR2Config = (): R2Config | null => {
  const accountId = readEnv("R2_ACCOUNT_ID");
  const endpoint =
    readEnv("R2_ENDPOINT")?.replace(/\/+$/, "") ??
    (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : undefined);
  const accessKeyId = readEnv("R2_ACCESS_KEY_ID");
  const secretAccessKey = readEnv("R2_SECRET_ACCESS_KEY");
  const bucket = readEnv("R2_BUCKET");
  return endpoint && accessKeyId && secretAccessKey && bucket
    ? { endpoint, accessKeyId, secretAccessKey, bucket }
    : null;
};

export const wantsR2 = () => readEnv("STORAGE_PROVIDER") === "r2";

const PUT_SECONDS = 600;
const DAY_SECONDS = 86_400;
const MAX_PRESIGN_SECONDS = 604_800;

const unescapeXml = (text: string) =>
  text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");

const encodeKey = (key: string) => key.split("/").map(encodeURIComponent).join("/");

const dispositionOf = (name: string) => {
  const clean = name.replace(/[\r\n"\\/]/g, "_").slice(0, 200);
  const ascii = clean.replace(/[^\x20-\x7e]/g, "_");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(clean)}`;
};

export const r2ServerStorage = (config: R2Config): ServerStorage => {
  const client = new AwsClient({
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    service: "s3",
    region: "auto",
  });
  const base = `${config.endpoint}/${config.bucket}`;
  const urlOf = (path: string) => new URL(`${base}/${encodeKey(path)}`);

  const presign = async (
    method: "GET" | "PUT",
    path: string,
    seconds: number,
    extra: Record<string, string> = {},
    headers: Record<string, string> = {},
    datetime?: string,
  ) => {
    const url = urlOf(path);
    url.searchParams.set("X-Amz-Expires", String(seconds));
    for (const [key, value] of Object.entries(extra)) url.searchParams.set(key, value);
    const signed = await client.sign(url.toString(), {
      method,
      headers,
      aws: { signQuery: true, ...(datetime ? { datetime } : {}) },
    });
    return signed.url;
  };

  return {
    async createUploadTarget(path) {
      try {
        const url = await presign("PUT", path, PUT_SECONDS);
        return { path, token: url, url };
      } catch (error) {
        logError("[storage] r2 upload target failed:", error);
        return null;
      }
    },

    async signUrls(paths, seconds, downloadName, stable = false) {
      const keys = [...new Set(paths.filter((key): key is string => !!key))];
      const urls = new Map<string, string>();
      const extra: Record<string, string> = downloadName
        ? { "response-content-disposition": dispositionOf(downloadName) }
        : {};
      let datetime: string | undefined;
      let lifetime = seconds;
      if (stable) {
        datetime = `${new Date().toISOString().slice(0, 10).replace(/-/g, "")}T000000Z`;
        lifetime = Math.min(seconds + 2 * DAY_SECONDS, MAX_PRESIGN_SECONDS);
        extra["response-cache-control"] = `private, max-age=${DAY_SECONDS}, immutable`;
      }
      await Promise.all(
        keys.map(async (key) => {
          try {
            urls.set(key, await presign("GET", key, lifetime, extra, {}, datetime));
          } catch (error) {
            logError("[storage] r2 signing failed:", error);
          }
        }),
      );
      return urls;
    },

    async stat(path) {
      const response = await client.fetch(urlOf(path).toString(), { method: "HEAD" });
      if (!response.ok) return null;
      return {
        size: Number(response.headers.get("content-length") ?? 0),
        contentType: response.headers.get("content-type"),
      };
    },

    async download(path) {
      const response = await client.fetch(urlOf(path).toString());
      return response.ok ? await response.blob() : null;
    },

    async readRange(path, start, end) {
      const response = await client.fetch(urlOf(path).toString(), {
        headers: { Range: `bytes=${start}-${end}` },
      });
      return response.ok ? new Uint8Array(await response.arrayBuffer()) : null;
    },

    async list(prefix) {
      const objects: StorageListing[] = [];
      let token: string | null = null;
      for (let page = 0; page < 100; page += 1) {
        const url = new URL(base);
        url.searchParams.set("list-type", "2");
        url.searchParams.set("max-keys", "1000");
        if (prefix) url.searchParams.set("prefix", prefix);
        if (token) url.searchParams.set("continuation-token", token);
        const response = await client.fetch(url.toString());
        if (!response.ok) return null;
        const xml = await response.text();
        for (const block of xml.match(/<Contents>[\s\S]*?<\/Contents>/g) ?? []) {
          const key = /<Key>([\s\S]*?)<\/Key>/.exec(block)?.[1];
          const size = /<Size>(\d+)<\/Size>/.exec(block)?.[1];
          const modified = /<LastModified>([\s\S]*?)<\/LastModified>/.exec(block)?.[1];
          const modifiedAt = modified === undefined ? Number.NaN : Date.parse(modified);
          if (key !== undefined && size !== undefined)
            objects.push({
              key: unescapeXml(key),
              size: Number(size),
              ...(Number.isNaN(modifiedAt) ? {} : { modifiedAt }),
            });
        }
        const next = /<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/.exec(xml)?.[1];
        if (!/<IsTruncated>true<\/IsTruncated>/.test(xml) || !next) {
          return { objects, truncated: false };
        }
        token = unescapeXml(next);
      }
      return { objects, truncated: true };
    },

    async remove(paths) {
      const keys = paths.filter((key): key is string => !!key);
      const results = await Promise.all(
        keys.map(async (key) => {
          const response = await client.fetch(urlOf(key).toString(), { method: "DELETE" });
          return response.ok || response.status === 404;
        }),
      );
      if (results.some((ok) => !ok)) {
        logError("[storage] r2 removal failed");
        return { ok: false, message: "Não foi possível remover os arquivos do armazenamento." };
      }
      return { ok: true };
    },
  };
};

export const r2BrowserStorage = (): BrowserStorage => ({
  async upload(target: UploadTarget, body, contentType) {
    if (!target.url) return false;
    try {
      const response = await fetch(target.url, {
        method: "PUT",
        body,
        headers: { "Content-Type": contentType },
      });
      return response.ok;
    } catch {
      return false;
    }
  },
});
