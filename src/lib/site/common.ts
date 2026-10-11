import type { CommonTranslation } from "@/lib/i18n/common";

import type { Language, PublishedFair, SiteSettingsMap, Translatable } from "./types";

export type PreviewSettings = Pick<
  SiteSettingsMap,
  "navigation" | "footer" | "labels" | "message_templates"
>;

/** The shared texts of the site (header, footer, card button, WhatsApp messages) from the CMS. */
export const commonFromSettings = (
  settings: PreviewSettings,
  lang: Language,
): CommonTranslation => ({
  nav: {
    collections: settings.navigation.collections[lang],
    custom: settings.navigation.custom[lang],
    brand: settings.navigation.brand[lang],
    story: settings.navigation.story[lang],
  },
  headerCta: settings.navigation.headerCta[lang],
  footerTagline: settings.footer.tagline[lang],
  printCta: settings.labels.printCta[lang],
  close: settings.labels.close[lang],
  whatsapp: {
    generic: settings.message_templates.generic[lang],
    custom: settings.message_templates.custom[lang],
    perPrint: (title) => settings.message_templates.perPrint[lang].replaceAll("{{print}}", title),
  },
});

/** A block as the preview needs it. */
export type PreviewBlock = { type: string; visible: boolean; content: Record<string, unknown> };

/** What a new page needs besides its blocks: its title, its pictures and the upcoming fairs. */
export type PreviewExtra = {
  title: Translatable | null;
  /** Library version → thumbnail address. */
  pictures: Record<string, string | null>;
  fairs: PublishedFair[];
};

export const noPreviewExtra: PreviewExtra = { title: null, pictures: {}, fairs: [] };

/**
 * Messages between the page editor and the preview (an iframe of the same origin): the preview
 * says when it is ready; the editor sends the draft, including what is not saved yet.
 */
export const PREVIEW_SOURCE = "memoria-cms-preview";

export type PreviewMessage =
  | { source: typeof PREVIEW_SOURCE; type: "ready" }
  | {
      source: typeof PREVIEW_SOURCE;
      type: "draft";
      blocks: PreviewBlock[];
      settings: PreviewSettings;
      extra: PreviewExtra;
      language: Language;
    };

export const isPreviewMessage = (data: unknown): data is PreviewMessage =>
  typeof data === "object" &&
  data !== null &&
  (data as { source?: unknown }).source === PREVIEW_SOURCE;
