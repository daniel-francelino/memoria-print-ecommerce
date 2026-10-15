import { useQuery } from "@tanstack/react-query";

import {
  getCollectionThumbs,
  getProductThumbs,
  getVariantThumbs,
} from "@/lib/erp/catalog/media-links.functions";

type ThumbsResult = { ok: true; thumbs: Record<string, string> } | { ok: false };

/** The server functions accept at most this many ids per call. */
const CHUNK = 50;

/**
 * How long a link is reused before asking again: 24 hours. While the same address is used the
 * browser keeps its own copy of the picture and storage is not read again as the person moves
 * between lists. This relies on the stable links of R2, which stay valid for more than that (see
 * `signUrls` in r2-storage.ts); with Supabase Storage, whose links last an hour, lower it.
 */
const REUSE_MS = 24 * 60 * 60_000;

type Entry = { url: string | null; at: number };

/** Links already obtained, by kind of record and then by id (`null`: the record has no picture). */
const remembered = new Map<string, Map<string, Entry>>();

const bucket = (name: string) => {
  let entries = remembered.get(name);
  if (!entries) {
    entries = new Map();
    remembered.set(name, entries);
  }
  return entries;
};

const fresh = (entry: Entry | undefined): entry is Entry =>
  entry !== undefined && Date.now() - entry.at < REUSE_MS;

/** Forgets every link, after a picture was changed: the next list asks for the new ones. */
export const forgetThumbs = () => remembered.clear();

/** What is already known for these ids, without asking the server. */
const known = (name: string, ids: string[]) => {
  const entries = bucket(name);
  const thumbs: Record<string, string> = {};
  for (const id of ids) {
    const entry = entries.get(id);
    if (fresh(entry) && entry.url) thumbs[id] = entry.url;
  }
  return thumbs;
};

/**
 * Thumbnails by record id (`id -> url`); records without an image are absent. Each id is asked for
 * once and its link is kept for the session, so lists that show the same pictures (a product in
 * the catalog, in stock, in a sale) reuse one address and the browser one download.
 */
function useThumbs(
  name: string,
  ids: string[],
  fetchThumbs: (ids: string[]) => Promise<ThumbsResult>,
) {
  const unique = [...new Set(ids)].sort();
  const entries = bucket(name);
  const missing = unique.filter((id) => !fresh(entries.get(id)));

  const { data } = useQuery({
    queryKey: [name, missing.join(",")],
    queryFn: async () => {
      const found: Record<string, string> = {};
      for (let start = 0; start < missing.length; start += CHUNK) {
        const chunk = missing.slice(start, start + CHUNK);
        const result = await fetchThumbs(chunk);
        // A failed call is not remembered: the next render asks again.
        if (!result.ok) continue;
        const at = Date.now();
        for (const id of chunk) entries.set(id, { url: result.thumbs[id] ?? null, at });
        Object.assign(found, result.thumbs);
      }
      return found;
    },
    enabled: missing.length > 0,
    // The links are kept above, not by the query: an answer kept here could outlive `forgetThumbs`.
    gcTime: 0,
  });

  // What was already known shows at once; what has just arrived is added by `data`.
  return { ...known(name, unique), ...(data ?? {}) };
}

export const useProductThumbs = (ids: string[]) =>
  useThumbs("product-thumbs", ids, (productIds) => getProductThumbs({ data: { productIds } }));

export const useCollectionThumbs = (ids: string[]) =>
  useThumbs("collection-thumbs", ids, (collectionIds) =>
    getCollectionThumbs({ data: { collectionIds } }),
  );

export const useVariantThumbs = (ids: string[]) =>
  useThumbs("variant-thumbs", ids, (variantIds) => getVariantThumbs({ data: { variantIds } }));
