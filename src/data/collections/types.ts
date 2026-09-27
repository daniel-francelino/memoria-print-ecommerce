import type { Language } from "@/lib/language";

/** One of the brand's official accent colors (never an arbitrary hex). */
export type FrameColor = "terracota" | "azul" | "cacto" | "amarelo" | "argila";

export interface CollectionPrint {
  id: string;
  title: Record<Language, string>;
  image: string;
  /** Natural pixel size of the artwork, used to render it at its own aspect ratio. */
  format: { width: number; height: number };
  /** Picked to match each artwork's dominant color, so its frame echoes the piece. */
  frameColor: FrameColor;
  alt: Record<Language, string>;
  text: Record<Language, string>;
}

/**
 * A themed set of prints (e.g. "Fortaleza by the Sea"). Each collection lives
 * in its own file under src/data/collections/, with its images under a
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
