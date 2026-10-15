import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { CommonTranslation } from "@/lib/shared/content/section-texts";
import {
  fillMessage,
  resolveLink,
  type Link,
  type ResolvedLink,
  type ResolvedLinks,
} from "@/lib/shared/content/link";
import type { RenderSite } from "@/lib/shared/content/render-model";
import type { Language } from "@/lib/shared/content/types";

type Render = {
  site: RenderSite;
  language: Language;
  setLanguage: (language: Language) => void;
  resolve: (link: Link | null | undefined) => ResolvedLink | null;
  pictureOf: (image: { versionId: string } | null | undefined) => string | null;
};

const RenderContext = createContext<Render | null>(null);

export function RenderProvider({
  site,
  language,
  onLanguageChange,
  children,
}: {
  site: RenderSite;
  language: Language;
  onLanguageChange: (language: Language) => void;
  children: ReactNode;
}) {
  const value = useMemo<Render>(
    () => ({
      site,
      language,
      setLanguage: onLanguageChange,
      resolve: (link) => resolveLink(link, site.links, language),
      pictureOf: (image) => (image ? (site.pictures[image.versionId] ?? null) : null),
    }),
    [site, language, onLanguageChange],
  );
  return <RenderContext.Provider value={value}>{children}</RenderContext.Provider>;
}

export function useRender(): Render {
  const value = useContext(RenderContext);
  if (!value) throw new Error("useRender precisa estar dentro de RenderProvider.");
  return value;
}

export function useResolvedLinks(content: Record<string, unknown>): ResolvedLinks {
  const { resolve } = useRender();
  const out: ResolvedLinks = {};
  for (const [key, value] of Object.entries(content)) {
    if (value && typeof value === "object" && "kind" in value) {
      out[key.replace(/Link$/, "")] = resolve(value as Link);
    }
  }
  return out;
}

const pick = (text: Record<Language, string> | undefined, language: Language) =>
  text?.[language]?.trim() || text?.pt?.trim() || "";

export function useCommonTexts(card?: {
  printCta?: unknown;
  closeLabel?: unknown;
}): CommonTranslation {
  const { site, language } = useRender();
  return useMemo<CommonTranslation>(
    () => ({
      printCta: typeof card?.printCta === "string" ? card.printCta : "",
      close: typeof card?.closeLabel === "string" ? card.closeLabel : "",
      whatsapp: {
        generic: pick(site.messages.generic, language),
        custom: pick(site.messages.custom, language),
        perPrint: (title) => fillMessage(pick(site.messages.perPrint, language), { print: title }),
      },
    }),
    [site.messages, language, card?.printCta, card?.closeLabel],
  );
}
