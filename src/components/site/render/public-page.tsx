import { useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, type MouseEvent } from "react";

import { rememberLanguage, useLanguage } from "@/lib/shared/language";
import type { PublicPageData } from "@/lib/shared/content/public-page";

import { RenderPageView } from "./render-page";

/**
 * A page of the release as a visitor sees it. The language comes from the address when the site
 * puts it there, otherwise from the visitor's choice (stored in the browser).
 */
export function PublicPageView({ page }: { page: PublicPageData }) {
  const router = useRouter();
  const stored = useLanguage();
  const { site } = page.model;

  const language =
    page.language ??
    (site.languages.active.includes(stored.language) ? stored.language : site.languages.fallback);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  // With the language in the address, the one visited is the visitor choice from now on.
  useEffect(() => {
    if (page.language) rememberLanguage(page.language);
  }, [page.language]);

  const onLanguageChange = useCallback(
    (next: typeof language) => {
      const target = page.alternates?.[next];
      if (page.alternates) {
        if (target) router.history.push(target);
        return;
      }
      stored.setLanguage(next);
    },
    [page.alternates, router, stored],
  );

  // Links of the site are plain addresses (so they work without scripts); with scripts they
  // navigate inside the app instead of reloading the document.
  const onClick = (event: MouseEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = (event.target as HTMLElement).closest("a");
    if (
      !anchor ||
      (anchor.target && anchor.target !== "_self") ||
      anchor.hasAttribute("download")
    ) {
      return;
    }
    const href = anchor.getAttribute("href");
    if (!href || !href.startsWith("/") || href.startsWith("//")) return;
    event.preventDefault();
    router.history.push(href);
  };

  return (
    <div onClick={onClick}>
      <RenderPageView model={page.model} language={language} onLanguageChange={onLanguageChange} />
    </div>
  );
}
