import { createServerFn } from "@tanstack/react-start";
import {
  getCookie,
  getRequestHeader,
  setResponseHeader,
  setResponseStatus,
} from "@tanstack/react-start/server";
import { z } from "zod";
import { LANGUAGE_COOKIE, isSupportedLanguage, languageFromHeader } from "@/lib/shared/language";
import { fail, type Result } from "@/lib/shared/server-utils";
import { getSupabaseAnonClient } from "@/lib/shared/supabase/anon";
import { resolvePublicPath, type PublicPageResult } from "@/lib/shared/content/public-page";
import { parsePublishedSite } from "@/lib/shared/content/published";
import { submitCustomRequestSchema } from "@/lib/shared/content/schemas";
import { buildRobots, buildSitemap } from "@/lib/shared/content/sitemap";
import type { Language, PublishedSite } from "@/lib/shared/content/types";
import { logError } from "@/lib/shared/logger";

type Read = { kind: "ok"; site: PublishedSite } | { kind: "none" } | { kind: "error" };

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

const readCached = async (): Promise<Read> => {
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

const visitorLanguage = (): Language | null => {
  const chosen = getCookie(LANGUAGE_COOKIE);
  if (chosen && isSupportedLanguage(chosen)) return chosen;
  return languageFromHeader(getRequestHeader("accept-language"));
};

export const getPublicPage = createServerFn({ method: "GET" })
  .validator(z.object({ pathname: z.string().max(500) }))
  .handler(async ({ data }): Promise<PublicPageResult> => {
    const read = await readCached();
    if (read.kind === "ok") return resolvePublicPath(read.site, data.pathname, visitorLanguage());
    setResponseStatus(503);
    setResponseHeader("Retry-After", "300");
    return { status: "unavailable", reason: read.kind };
  });

export const getPublishedSeoFiles = createServerFn({ method: "GET" }).handler(
  async (): Promise<{ sitemap: string | null; robots: string }> => {
    const read = await readCached();
    if (read.kind === "ok") {
      return { sitemap: buildSitemap(read.site), robots: buildRobots(read.site) };
    }
    return { sitemap: null, robots: "User-agent: *\nDisallow: /\n" };
  },
);

export const submitCustomRequest = createServerFn({ method: "POST" })
  .validator(submitCustomRequestSchema)
  .handler(async ({ data }): Promise<Result<{ number: number }>> => {
    const { data: number, error } = await getSupabaseAnonClient().rpc(
      "site_submit_custom_request",
      {
        p_name: data.name,
        p_email: data.email,
        p_phone: data.phone,
        p_language: data.language,
        p_message: data.message,
        p_print: data.print,
        p_consent: data.consent,
        p_website: data.website,
      },
    );
    if (error) return fail(error, "Não foi possível enviar o pedido. Tente de novo.");
    return { ok: true, number: Number(number) };
  });
