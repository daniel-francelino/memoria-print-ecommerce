import { useQuery } from "@tanstack/react-query";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import type { Language } from "@/lib/shared/language";
import { QueryKey } from "@/lib/shared/query-keys";
import { FAVORITE_COUNT_CACHE_SECONDS, favoriteCountLabel } from "@/lib/site/shop/favorite-count";
import { getProductFavoriteCount } from "@/lib/site/shop/favorite-count.functions";

const STALE_MS = FAVORITE_COUNT_CACHE_SECONDS * 1000;
const LOCALE_BY_LANGUAGE: Record<Language, string> = { pt: "pt-PT", en: "en-GB", es: "es-ES" };

export function FavoriteCount({ productId, className }: { productId: string; className?: string }) {
  const lang = useShopLanguage();
  const texts = useShopTexts().favorites;
  const query = useQuery({
    queryKey: [QueryKey.ProductFavoriteCount, productId],
    queryFn: () => getProductFavoriteCount({ data: { productId } }),
    staleTime: STALE_MS,
    gcTime: STALE_MS,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const label = favoriteCountLabel(query.data?.count, LOCALE_BY_LANGUAGE[lang], texts.savedBy);
  if (!label) return null;
  return <p className={className}>{label}</p>;
}
