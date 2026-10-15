import { createServerFn } from "@tanstack/react-start";
import { getCookie, getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";

import { LANGUAGE_COOKIE, isSupportedLanguage, languageFromHeader } from "@/lib/shared/language";
import { fail, type Result } from "@/lib/shared/server-utils";
import { getSupabaseAnonClient } from "@/lib/shared/supabase/anon";

import { resolvePublicPath, type PublicPageResult } from "@/lib/shared/content/public-page";
import { parsePublishedSite } from "@/lib/shared/content/published";
import { submitCustomRequestSchema } from "@/lib/shared/content/schemas";
import { buildRobots, buildSitemap } from "@/lib/shared/content/sitemap";
import type { Language, PublishedSite } from "@/lib/shared/content/types";

const readPublished = async (): Promise<PublishedSite | null> => {
  const { data, error } = await getSupabaseAnonClient().rpc("site_published_content");
  if (error) {
    console.error("site_published_content failed", error.message);
    return null;
  }
  if (!data) return null;
  const site = parsePublishedSite(data);
  if (!site) console.error("site_published_content returned an unexpected shape");
  return site;
};

/**
 * Latest published release, read with the public key (no session), for the public site. Returns
 * null when nothing was published yet or the content cannot be read: the site then keeps its
 * static content, so it is never left empty (docs/cms-site.md, section 4.5).
 */
export const getPublishedSite = createServerFn({ method: "GET" }).handler(readPublished);

/**
 * The release is read once every few seconds and shared by every request that arrives meanwhile:
 * a page costs no query of its own. A new publication shows up within `CACHE_MS`.
 */
const CACHE_MS = 10_000;
let cached: { at: number; site: PublishedSite | null } | null = null;
let pending: Promise<PublishedSite | null> | null = null;

const readCached = async (): Promise<PublishedSite | null> => {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.site;
  pending ??= readPublished()
    .then((site) => {
      cached = { at: Date.now(), site };
      return site;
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
 * or where the address now leads, or «not found». `static` when there is no release to read, so the
 * site keeps the content of the code and is never left empty.
 */
export const getPublicPage = createServerFn({ method: "GET" })
  .validator(z.object({ pathname: z.string().max(500) }))
  .handler(async ({ data }): Promise<PublicPageResult> => {
    const site = await readCached();
    return site ? resolvePublicPath(site, data.pathname, visitorLanguage()) : { status: "static" };
  });

/**
 * sitemap.xml and robots.txt of the published release, for the routes that will serve them when
 * the site is connected to the CMS. Null when nothing was published (the site keeps its own).
 */
export const getPublishedSeoFiles = createServerFn({ method: "GET" }).handler(
  async (): Promise<{ sitemap: string; robots: string } | null> => {
    const site = await readCached();
    return site ? { sitemap: buildSitemap(site), robots: buildRobots(site) } : null;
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
