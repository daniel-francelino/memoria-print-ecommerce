import type { Language } from "@/lib/shared/language";

export interface CollectionPrint {
  id: string;
  title: Record<Language, string>;
  image: string;
  format: { width: number; height: number };
  alt: Record<Language, string>;
  text: Record<Language, string>;
}

export interface CollectionPrint {
  id: string;
  title: Record<Language, string>;
  image: string;
  format: { width: number; height: number };
  alt: Record<Language, string>;
  text: Record<Language, string>;
}

export interface Collection {
  slug: string;
  name: string;
  accentClass: string;
  cover: string;
  description: Record<Language, string>;
  prints: CollectionPrint[];
}
