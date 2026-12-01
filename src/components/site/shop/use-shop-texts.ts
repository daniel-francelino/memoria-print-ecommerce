import { createContext, useContext } from "react";
import { RenderContext } from "@/hooks/site/render/use-render";
import type { Language } from "@/lib/shared/content/types";
import { DEFAULT_SHOP_LANGUAGE, shopTexts, type ShopTexts } from "@/lib/site/shop/shop-texts";

export const ShopLanguageContext = createContext<Language | null>(null);

export const useShopLanguage = (): Language => {
  const render = useContext(RenderContext);
  const own = useContext(ShopLanguageContext);
  return render?.language ?? own ?? DEFAULT_SHOP_LANGUAGE;
};

export const useShopTexts = (): ShopTexts => shopTexts[useShopLanguage()];
