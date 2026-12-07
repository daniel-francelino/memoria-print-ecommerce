import { useRouter } from "@tanstack/react-router";
import { useCallback, useEffect } from "react";
import { PreferencesMenu } from "@/components/site/shop/preferences-menu";
import { rememberLanguage, useLanguage } from "@/lib/shared/language";
import type { PublicPageData } from "@/lib/shared/content/public-page";
import { RenderPageView } from "./render-page";
import { useInternalLinkClick } from "./use-internal-links";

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

  const onClick = useInternalLinkClick();

  return (
    <div onClick={onClick}>
      <RenderPageView
        model={page.model}
        language={language}
        onLanguageChange={onLanguageChange}
        preferences={<PreferencesMenu onLanguageChange={onLanguageChange} />}
      />
    </div>
  );
}
