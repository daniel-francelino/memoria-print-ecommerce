import type { Language, Translatable } from "@/lib/shared/content/types";

const empty = (text: string | null | undefined) => !text?.trim();

const missingIn = (field: string, value: Translatable, languages: Language[]) =>
  languages.filter((lang) => empty(value[lang])).map((lang) => `${field}.${lang}`);

export function productMissing(
  value: { title: Translatable; text: Translatable; alt: Translatable },
  inherited: { name: string; alt: string | null; hasImage: boolean },
  languages: Language[],
): string[] {
  const title = { ...value.title, pt: value.title.pt.trim() || inherited.name };
  const alt = { ...value.alt, pt: value.alt.pt.trim() || (inherited.alt ?? "") };
  const hasText = Object.values(value.text).some((text) => !empty(text));
  return [
    ...missingIn("title", title, languages),
    ...(hasText ? missingIn("text", value.text, languages) : []),
    ...missingIn("alt", alt, languages),
    ...(inherited.hasImage ? [] : ["image"]),
  ];
}

export function collectionMissing(
  description: Translatable,
  inherited: { description: string | null; hasCover: boolean },
  languages: Language[],
): string[] {
  const resolved = {
    ...description,
    pt: description.pt.trim() || (inherited.description ?? "").trim(),
  };
  return [
    ...missingIn("description", resolved, languages),
    ...(inherited.hasCover ? [] : ["cover"]),
  ];
}
