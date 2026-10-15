import type { Collection } from "@/lib/shared/content/collections-types";
import type { Language } from "@/lib/shared/language";

import type { RenderSite } from "./render-model";
import type { Translatable } from "./types";

/** A text in the three languages; an empty language shows the Portuguese text. */
const filled = (text: Translatable): Record<Language, string> => ({
  pt: text.pt,
  en: text.en.trim() || text.pt,
  es: text.es.trim() || text.pt,
});

/**
 * The showcase of the site as the catalogue and the collections draw it (the shape of the
 * collections that used to live in the code). A print whose image has no address yet is left out,
 * and so is a collection left without prints. Null when the showcase is empty, so the caller keeps
 * the prints of the code until the ERP has something on the site.
 */
export function showcaseCollections(site: RenderSite): Collection[] | null {
  const out = site.showcase.collections.flatMap((collection) => {
    const prints = collection.prints.flatMap((print) => {
      const image = site.pictures[print.image.versionId];
      if (!image) return [];
      return [
        {
          id: print.id,
          title: filled(print.title),
          text: filled(print.text),
          alt: filled(print.alt),
          image,
          format: { width: print.image.width ?? 1000, height: print.image.height ?? 1000 },
        },
      ];
    });
    if (prints.length === 0) return [];
    return [
      {
        slug: collection.slug,
        name: collection.name,
        accentClass: "",
        cover: collection.cover ? (site.pictures[collection.cover.versionId] ?? "") : "",
        description: filled(collection.description),
        prints,
      },
    ];
  });
  return out.length > 0 ? out : null;
}
