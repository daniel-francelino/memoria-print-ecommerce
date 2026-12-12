import { useMemo, type ReactNode } from "react";
import { resolveLink } from "@/lib/shared/content/link";
import type { RenderSite } from "@/lib/shared/content/render-model";
import type { Language } from "@/lib/shared/content/types";
import { RenderContext } from "@/hooks/site/render/use-render";
import type { Render } from "@/hooks/site/render/use-render";

export function RenderProvider({
  site,
  language,
  onLanguageChange,
  preferences,
  footerLegal,
  year,
  children,
}: {
  site: RenderSite;
  language: Language;
  onLanguageChange: (language: Language) => void;
  preferences?: ReactNode;
  footerLegal?: ReactNode;
  year?: number;
  children: ReactNode;
}) {
  const value = useMemo<Render>(
    () => ({
      site,
      language,
      setLanguage: onLanguageChange,
      preferences,
      footerLegal,
      year: year ?? new Date().getUTCFullYear(),
      resolve: (link) => resolveLink(link, site.links, language),
      pictureOf: (image) => (image ? (site.pictures[image.versionId] ?? null) : null),
    }),
    [site, language, onLanguageChange, preferences, footerLegal, year],
  );
  return <RenderContext.Provider value={value}>{children}</RenderContext.Provider>;
}
