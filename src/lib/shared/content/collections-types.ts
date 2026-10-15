import type { Language } from "@/lib/shared/language";

export interface CollectionPrint {
  id: string;
  title: Record<Language, string>;
  image: string;
  /** Natural pixel size of the artwork, used to render it at its own aspect ratio. */
  format: { width: number; height: number };
  alt: Record<Language, string>;
  text: Record<Language, string>;
}

/** A themed set of prints (e.g. "Fortaleza by the Sea"), as the showcase of the site gives it. */
export interface CollectionPrint {
  id: string;
  title: Record<Language, string>;
  image: string;
  /** Natural pixel size of the artwork, used to render it at its own aspect ratio. */
  format: { width: number; height: number };
  alt: Record<Language, string>;
  text: Record<Language, string>;
}

/**
 * A themed set of prints (e.g. "Fortaleza by the Sea"). Each collection lives

 * matching folder in src/assets/collections/<slug>/. No API: new collections
 * are added by creating both and registering the collection in ./index.ts.
 */
export interface Collection {
  slug: string;
  name: string;
  accentClass: string;
  cover: string;
  description: Record<Language, string>;
  prints: CollectionPrint[];
}
