import { DEFAULT_SHOP_LANGUAGE, shopTexts, type ShopTexts } from "@/lib/site/shop/shop-texts";
import type { Language } from "@/lib/shared/content/types";
import { isSupportedLanguage } from "@/lib/shared/language";

export const SHOP_ROUTE_ID = "/(site)/_store";

type MatchLike = { routeId: string; loaderData?: unknown; params?: unknown };

const LANG_PARAM = "lang";

const languageOf = (data: unknown): string | null =>
  typeof data === "object" &&
  data !== null &&
  "language" in data &&
  typeof data.language === "string"
    ? data.language
    : null;

const paramLanguageOf = (params: unknown): string | null =>
  typeof params === "object" &&
  params !== null &&
  LANG_PARAM in params &&
  typeof params[LANG_PARAM] === "string"
    ? params[LANG_PARAM]
    : null;

export const shopLanguageOf = (matches: ReadonlyArray<MatchLike>): Language | null => {
  const fromUrl = matches.map((match) => paramLanguageOf(match.params)).find(Boolean);
  if (fromUrl && isSupportedLanguage(fromUrl)) return fromUrl;
  const code = languageOf(matches.find((match) => match.routeId === SHOP_ROUTE_ID)?.loaderData);
  return code && isSupportedLanguage(code) ? code : null;
};

export const shopTextsOf = (matches: ReadonlyArray<MatchLike>): ShopTexts =>
  shopTexts[shopLanguageOf(matches) ?? DEFAULT_SHOP_LANGUAGE];
