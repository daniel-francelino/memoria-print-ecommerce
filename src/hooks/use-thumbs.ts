import { useQuery } from "@tanstack/react-query";

import {
  getCollectionThumbs,
  getProductThumbs,
  getVariantThumbs,
} from "@/lib/media/links.functions";

type ThumbsResult = { ok: true; thumbs: Record<string, string> } | { ok: false };

/** The server functions accept at most this many ids per call. */
const CHUNK = 50;

/** Thumbnails by record id (`id -> url`); records without an image are absent. */
function useThumbs(
  name: string,
  ids: string[],
  fetchThumbs: (ids: string[]) => Promise<ThumbsResult>,
) {
  const unique = [...new Set(ids)].sort();
  const { data } = useQuery({
    queryKey: [name, unique.join(",")],
    queryFn: async () => {
      const thumbs: Record<string, string> = {};
      for (let start = 0; start < unique.length; start += CHUNK) {
        const result = await fetchThumbs(unique.slice(start, start + CHUNK));
        if (result.ok) Object.assign(thumbs, result.thumbs);
      }
      return thumbs;
    },
    enabled: unique.length > 0,
    staleTime: 60_000,
  });
  return data ?? {};
}

export const useProductThumbs = (ids: string[]) =>
  useThumbs("product-thumbs", ids, (productIds) => getProductThumbs({ data: { productIds } }));

export const useCollectionThumbs = (ids: string[]) =>
  useThumbs("collection-thumbs", ids, (collectionIds) =>
    getCollectionThumbs({ data: { collectionIds } }),
  );

export const useVariantThumbs = (ids: string[]) =>
  useThumbs("variant-thumbs", ids, (variantIds) => getVariantThumbs({ data: { variantIds } }));
