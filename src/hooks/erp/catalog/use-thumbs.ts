import { useQuery } from "@tanstack/react-query";
import {
  getCollectionThumbs,
  getProductThumbs,
  getVariantThumbs,
} from "@/lib/erp/catalog/media-links.functions";

type ThumbsResult = { ok: true; thumbs: Record<string, string> } | { ok: false };

const CHUNK = 50;

const REUSE_MS = 24 * 60 * 60_000;

type Entry = { url: string | null; at: number };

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

export const forgetThumbs = () => remembered.clear();

const known = (name: string, ids: string[]) => {
  const entries = bucket(name);
  const thumbs: Record<string, string> = {};
  for (const id of ids) {
    const entry = entries.get(id);
    if (fresh(entry) && entry.url) thumbs[id] = entry.url;
  }
  return thumbs;
};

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
        if (!result.ok) continue;
        const at = Date.now();
        for (const id of chunk) entries.set(id, { url: result.thumbs[id] ?? null, at });
        Object.assign(found, result.thumbs);
      }
      return found;
    },
    enabled: missing.length > 0,
    gcTime: 0,
  });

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
