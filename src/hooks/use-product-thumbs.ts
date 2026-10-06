import { useQuery } from "@tanstack/react-query";

import { getProductThumbs } from "@/lib/media/links.functions";

/** Main-image thumbnails of the given products (id -> url); products without one are absent. */
export function useProductThumbs(productIds: string[]) {
  const ids = [...new Set(productIds)].sort();
  const { data } = useQuery({
    queryKey: ["product-thumbs", ids.join(",")],
    queryFn: async () => {
      const thumbs: Record<string, string> = {};
      for (let start = 0; start < ids.length; start += 50) {
        const result = await getProductThumbs({
          data: { productIds: ids.slice(start, start + 50) },
        });
        if (result.ok) Object.assign(thumbs, result.thumbs);
      }
      return thumbs;
    },
    enabled: ids.length > 0,
    staleTime: 60_000,
  });
  return data ?? {};
}
