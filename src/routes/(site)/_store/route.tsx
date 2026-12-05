import {
  Outlet,
  createFileRoute,
  useNavigate,
  useParams,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import { useCallback, useMemo } from "react";
import { ShopShell } from "@/components/site/shop/shop-shell";
import { logError } from "@/lib/shared/logger";
import { isSupportedLanguage, rememberLanguage } from "@/lib/shared/language";
import type { Language } from "@/lib/shared/content/types";
import { getShopChrome } from "@/lib/site/public/public.functions";
import { fallbackChromeLanguage } from "@/lib/site/shop/chrome-language";
import { prefetchMarkets } from "@/lib/site/shop/catalog-queries";
import { isAccountPath } from "@/lib/site/shop/account/account-paths";
import { CHECKOUT_PATH, isPath, isTokenPagePath } from "@/lib/site/shop/shop-paths";

const CHROME_STALE_MS = 60_000;

export const Route = createFileRoute("/(site)/_store")({
  staleTime: CHROME_STALE_MS,
  loader: async ({ context }) => {
    const [chrome] = await Promise.all([
      getShopChrome().catch((error: unknown) => {
        logError("shop chrome failed", error);
        return { status: "unavailable" as const, language: fallbackChromeLanguage() };
      }),
      prefetchMarkets(context.queryClient),
    ]);
    return chrome;
  },
  component: ShopLayout,
});

function ShopLayout() {
  const chrome = Route.useLoaderData();
  const router = useRouter();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { lang } = useParams({ strict: false });
  const routeLanguage = lang && isSupportedLanguage(lang) ? lang : null;
  const shown = useMemo(
    () => (routeLanguage ? { ...chrome, language: routeLanguage } : chrome),
    [chrome, routeLanguage],
  );
  const onLanguageChange = useCallback(
    (next: Language) => {
      rememberLanguage(next);
      if (routeLanguage) {
        void navigate({
          to: ".",
          params: (previous) => ({ ...previous, lang: next }),
          search: (previous) => previous,
        });
        return;
      }
      void router.invalidate();
    },
    [navigate, router, routeLanguage],
  );
  return (
    <ShopShell
      chrome={shown}
      minimalHeader={isPath(pathname, CHECKOUT_PATH)}
      hideCollectionsNav={isAccountPath(pathname) || isTokenPagePath(pathname)}
      onLanguageChange={onLanguageChange}
    >
      <Outlet />
    </ShopShell>
  );
}
