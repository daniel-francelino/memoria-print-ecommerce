import { DEFAULT_SHOP_LANGUAGE, shopTexts, type ShopTexts } from "@/lib/site/shop/shop-texts";
import type { Language } from "@/lib/shared/content/types";
import { isSupportedLanguage } from "@/lib/shared/language";

export const SHOP_ROUTE_ID = "/(site)/_store";

type MatchLike = { routeId: string; loaderData?: unknown };

const languageOf = (data: unknown): string | null =>
  typeof data === "object" &&
  data !== null &&
  "language" in data &&
  typeof data.language === "string"
    ? data.language
    : null;

export const shopLanguageOf = (matches: ReadonlyArray<MatchLike>): Language | null => {
  const code = languageOf(matches.find((match) => match.routeId === SHOP_ROUTE_ID)?.loaderData);
  return code && isSupportedLanguage(code) ? code : null;
};

export const shopTextsOf = (matches: ReadonlyArray<MatchLike>): ShopTexts =>
  shopTexts[shopLanguageOf(matches) ?? DEFAULT_SHOP_LANGUAGE];
