import { parsePublishedSite } from "@/lib/shared/content/published";
import type { PublishedSite } from "@/lib/shared/content/types";
import { logError } from "@/lib/shared/logger";
import { getSupabaseAnonClient } from "@/lib/shared/supabase/anon";

export type Read = { kind: "ok"; site: PublishedSite } | { kind: "none" } | { kind: "error" };

const readPublished = async (): Promise<Read> => {
  const { data, error } = await getSupabaseAnonClient().rpc("site_published_content");
  if (error) {
    logError("site_published_content failed", error.message);
    return { kind: "error" };
  }
  if (!data) return { kind: "none" };
  const site = parsePublishedSite(data);
  if (!site) {
    logError("site_published_content returned an unexpected shape");
    return { kind: "error" };
  }
  return { kind: "ok", site };
};

const CACHE_MS = 10_000;
let cached: { at: number; read: Read } | null = null;
let lastGood: PublishedSite | null = null;
let pending: Promise<Read> | null = null;

export const readCached = async (): Promise<Read> => {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.read;
  pending ??= readPublished()
    .then((read) => {
      if (read.kind === "ok") lastGood = read.site;
      if (read.kind === "none") lastGood = null;
      const served: Read =
        read.kind === "error" && lastGood ? { kind: "ok", site: lastGood } : read;
      if (read.kind !== "error" || lastGood) cached = { at: Date.now(), read: served };
      return served;
    })
    .finally(() => {
      pending = null;
    });
  return pending;
};
