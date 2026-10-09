import { createServerFn } from "@tanstack/react-start";

import { getSupabaseAnonClient } from "@/lib/supabase/anon";

import { parsePublishedSite } from "./published";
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
