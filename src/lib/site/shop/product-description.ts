import {
  docText,
  emptyRich,
  isDocEmpty,
  richIn,
  type RichDoc,
  type RichNode,
  type RichTranslatable,
} from "@/lib/shared/content/richtext";
import {
  resolveLink,
  type Link,
  type LinkContext,
  type ResolvedLink,
} from "@/lib/shared/content/link";
import { SUPPORTED_LANGUAGES, type Language } from "@/lib/shared/content/types";

const SEO_LANGUAGE: Language = "pt";
const SAFE_HREF = /^(https:\/\/|\/(?!\/))/;
const WHITESPACE = /\s+/g;

const NO_LINK_TARGETS: LinkContext = {
  pages: {},
  collections: {},
  productSlugs: {},
  catalogPageId: null,
  homePageId: null,
  whatsapp: "",
  email: "",
  languageInUrl: false,
  defaultLanguage: "pt",
};

const withoutImages = (nodes: RichNode[]): RichNode[] =>
  nodes
    .filter((node) => node.type !== "image" && node.type !== "imageText")
    .map((node) => (node.content ? { ...node, content: withoutImages(node.content) } : node));

export const descriptionOf = (
  value: Partial<Record<Language, RichDoc>> | null | undefined,
): RichTranslatable => {
  const base = emptyRich();
  if (!value) return base;
  return Object.fromEntries(
    SUPPORTED_LANGUAGES.map((lang) => [lang, value[lang] ?? base[lang]]),
  ) as RichTranslatable;
};

export const descriptionDoc = (
  value: RichTranslatable | null | undefined,
  language: Language,
  allowImages = false,
): RichDoc | null => {
  if (!value) return null;
  const doc = richIn(value, language);
  const clean: RichDoc = allowImages ? doc : { ...doc, content: withoutImages(doc.content) };
  return isDocEmpty(clean) ? null : clean;
};

export const descriptionPlainText = (
  value: RichTranslatable | null | undefined,
  language: Language = SEO_LANGUAGE,
): string | null => {
  const doc = descriptionDoc(value, language);
  if (!doc) return null;
  const text = docText(doc).replace(WHITESPACE, " ").trim();
  return text || null;
};

const hasOwnText = (value: RichTranslatable, language: Language): boolean => {
  const own = value[language];
  return !isDocEmpty(own) && docText(own).replace(WHITESPACE, " ").trim().length > 0;
};

export const translatedLanguagesOf = (
  title: Record<Language, string>,
  description: Partial<Record<Language, RichDoc>> | null | undefined,
): Language[] => {
  const rich = descriptionOf(description);
  return SUPPORTED_LANGUAGES.filter(
    (language) => title[language].trim().length > 0 && hasOwnText(rich, language),
  );
};

export const descriptionLinkResolver =
  (language: Language) =>
  (link: Link | null | undefined): ResolvedLink | null => {
    const resolved = resolveLink(link, NO_LINK_TARGETS, language);
    return resolved && SAFE_HREF.test(resolved.href) ? resolved : null;
  };
