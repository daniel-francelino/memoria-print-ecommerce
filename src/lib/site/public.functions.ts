import { createServerFn } from "@tanstack/react-start";

import { fail, type Result } from "@/lib/server-utils";
import { getSupabaseAnonClient } from "@/lib/supabase/anon";

import { parsePublishedSite } from "./published";
import { submitCustomRequestSchema } from "./schemas";
import { buildRobots, buildSitemap } from "./sitemap";
import type { PublishedSite } from "./types";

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
 * sitemap.xml and robots.txt of the published release, for the routes that will serve them when
 * the site is connected to the CMS. Null when nothing was published (the site keeps its own).
 */
export const getPublishedSeoFiles = createServerFn({ method: "GET" }).handler(
  async (): Promise<{ sitemap: string; robots: string } | null> => {
    const site = await readPublished();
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
