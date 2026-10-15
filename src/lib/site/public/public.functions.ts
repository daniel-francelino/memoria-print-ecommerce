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

type Read = { kind: "ok"; site: PublishedSite } | { kind: "none" } | { kind: "error" };

const readPublished = async (): Promise<Read> => {
  const { data, error } = await getSupabaseAnonClient().rpc("site_published_content");
  if (error) {
    console.error("site_published_content failed", error.message);
    return { kind: "error" };
  }
  if (!data) return { kind: "none" };
  const site = parsePublishedSite(data);
  if (!site) {
    console.error("site_published_content returned an unexpected shape");
    return { kind: "error" };
  }
  return { kind: "ok", site };
};

/**
 * The release is read once every few seconds and shared by every request that arrives meanwhile:
 * a page costs no query of its own. A new publication shows up within `CACHE_MS`. The last good
 * release is kept: if a later read fails the site keeps serving it, and a failure is never cached
 * as if nothing had been published.
 */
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
      // A failure is retried at once by the next request unless a good release covers it.
      if (read.kind !== "error" || lastGood) cached = { at: Date.now(), read: served };
      return served;
    })
    .finally(() => {
      pending = null;
    });
  return pending;
};

/** The language the visitor asks for: the one chosen before (cookie), else the browser one. */
const visitorLanguage = (): Language | null => {
  const chosen = getCookie(LANGUAGE_COOKIE);
  if (chosen && isSupportedLanguage(chosen)) return chosen;
  return languageFromHeader(getRequestHeader("accept-language"));
};

/**
 * The page the public site shows for an address, from the latest release: the page ready to draw,
 * or where the address now leads, or «not found». `unavailable` (answered with 503) when there is
 * no release to serve: the site has no content of its own.
 */
export const getPublicPage = createServerFn({ method: "GET" })
  .validator(z.object({ pathname: z.string().max(500) }))
  .handler(async ({ data }): Promise<PublicPageResult> => {
    const read = await readCached();
    if (read.kind === "ok") return resolvePublicPath(read.site, data.pathname, visitorLanguage());
    setResponseStatus(503);
    setResponseHeader("Retry-After", "300");
    return { status: "unavailable", reason: read.kind };
  });

/**
 * sitemap.xml and robots.txt of the published release. When there is no release to serve, the
 * sitemap is empty and robots.txt closes the site, so nothing unpublished gets indexed.
 */
export const getPublishedSeoFiles = createServerFn({ method: "GET" }).handler(
  async (): Promise<{ sitemap: string | null; robots: string }> => {
    const read = await readCached();
    if (read.kind === "ok") {
      return { sitemap: buildSitemap(read.site), robots: buildRobots(read.site) };
    }
    return { sitemap: null, robots: "User-agent: *\nDisallow: /\n" };
  },
);

/**
 * A custom print request from the form of the public site (docs/cms-site.md, phase 6), sent with
 * the public key. The database validates it again, drops what robots send and limits how many
 * arrive per contact and per hour. The form itself comes with the integration of the site.
 */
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
