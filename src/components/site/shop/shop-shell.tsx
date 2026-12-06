import { useEffect, type ReactNode } from "react";
import { RenderProvider } from "@/components/site/render/context";
import { LayoutView } from "@/components/site/render/layouts";
import { useInternalLinkClick } from "@/components/site/render/use-internal-links";
import { CountryBar } from "@/components/site/shop/country-bar";
import { PreferencesMenu } from "@/components/site/shop/preferences-menu";
import { ShopCollectionsNav } from "@/components/site/shop/shop-collections-nav";
import { shopLinkClass } from "@/components/site/shop/shop-styles";
import { ShopLanguageContext, useShopTexts } from "@/components/site/shop/use-shop-texts";
import logoMemoria from "@/assets/shared/logo-memoria-transparent.png";
import { layoutFor, type RenderLayout } from "@/lib/shared/content/render-model";
import type { Language } from "@/lib/shared/content/types";
import type { ShopChrome } from "@/lib/site/public/public.functions";

const MINIMAL_HEADER = "header.minimal";
const HOME_PATH = "/";
const LOGO_WIDTH = 740;
const LOGO_HEIGHT = 410;

const frame =
  "flex min-h-screen flex-col bg-areia text-tinta [&_footer_a]:inline-flex [&_footer_a]:min-h-11 [&_footer_a]:items-center";
const body = "mx-auto w-full max-w-6xl flex-1 px-6 py-12";

const minimalHeaderOf = (layouts: Record<string, RenderLayout>): RenderLayout | null =>
  Object.values(layouts).find(
    (layout) => layout.region === "header" && layout.component === MINIMAL_HEADER,
  ) ?? null;

function UnavailableFrame({ children }: { children: ReactNode }) {
  const texts = useShopTexts();
  return (
    <div className={frame}>
      <header className="border-b border-borda/70">
        <div className="mx-auto flex max-w-6xl items-center px-6 py-3 sm:py-4">
          <a href={HOME_PATH} aria-label={texts.state.home} className="flex min-h-11 items-center">
            <img
              src={logoMemoria}
              alt="Memoria Print"
              width={LOGO_WIDTH}
              height={LOGO_HEIGHT}
              className="h-12 w-auto sm:h-14"
            />
          </a>
        </div>
      </header>
      <main className={body}>{children}</main>
      <footer className="border-t border-borda px-6 py-6">
        <div className="mx-auto max-w-6xl">
          <a href={HOME_PATH} className={shopLinkClass}>
            {texts.state.home}
          </a>
        </div>
      </footer>
    </div>
  );
}

export function ShopShell({
  chrome,
  minimalHeader,
  hideCollectionsNav = false,
  onLanguageChange,
  children,
}: {
  chrome: ShopChrome;
  minimalHeader: boolean;
  hideCollectionsNav?: boolean;
  onLanguageChange: (language: Language) => void;
  children: ReactNode;
}) {
  const onClick = useInternalLinkClick();

  useEffect(() => {
    document.documentElement.lang = chrome.language;
  }, [chrome.language]);

  if (chrome.status !== "ready") {
    return (
      <ShopLanguageContext.Provider value={chrome.language}>
        <UnavailableFrame>{children}</UnavailableFrame>
      </ShopLanguageContext.Provider>
    );
  }

  const { site, page } = chrome.model;
  const header =
    (minimalHeader ? minimalHeaderOf(site.layouts) : null) ?? layoutFor(site, page, "header");
  const footer = layoutFor(site, page, "footer");

  return (
    <ShopLanguageContext.Provider value={chrome.language}>
      <RenderProvider site={site} language={chrome.language} onLanguageChange={onLanguageChange}>
        <div className={frame} onClick={onClick}>
          {header ? <LayoutView layout={header} /> : null}
          {minimalHeader ? null : (
            <div className="border-b border-borda/70">
              <div className="mx-auto flex max-w-6xl justify-end px-6 py-1">
                <PreferencesMenu onLanguageChange={onLanguageChange} />
              </div>
            </div>
          )}
          {minimalHeader ? null : <CountryBar />}
          {minimalHeader || hideCollectionsNav ? null : <ShopCollectionsNav />}
          <main className={body}>{children}</main>
          {footer ? <LayoutView layout={footer} /> : null}
        </div>
      </RenderProvider>
    </ShopLanguageContext.Provider>
  );
}
