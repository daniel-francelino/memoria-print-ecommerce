import { Outlet, createFileRoute, useRouter, useRouterState } from "@tanstack/react-router";
import { useCallback } from "react";
import { ShopShell } from "@/components/site/shop/shop-shell";
import { logError } from "@/lib/shared/logger";
import { rememberLanguage } from "@/lib/shared/language";
import type { Language } from "@/lib/shared/content/types";
import { getShopChrome } from "@/lib/site/public/public.functions";
import { fallbackChromeLanguage } from "@/lib/site/shop/chrome-language";
import { prefetchMarkets } from "@/lib/site/shop/catalog-queries";
import { CHECKOUT_PATH, isPath } from "@/lib/site/shop/shop-paths";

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
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const onLanguageChange = useCallback(
    (next: Language) => {
      rememberLanguage(next);
      void router.invalidate();
    },
    [router],
  );
  return (
    <ShopShell
      chrome={chrome}
      minimalHeader={isPath(pathname, CHECKOUT_PATH)}
      onLanguageChange={onLanguageChange}
    >
      <Outlet />
    </ShopShell>
  );
}
