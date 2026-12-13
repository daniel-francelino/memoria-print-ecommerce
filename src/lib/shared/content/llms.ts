import { EMAIL_ADDRESS, INSTAGRAM_URL } from "@/lib/shared/contact";
import { collectionIndexPath } from "@/lib/shared/content/store-paths";
import { SUPPORTED_LANGUAGES, type Language } from "@/lib/shared/language";

const BRAND_NAME = "Memoria Print";
const SUMMARY =
  "Prints decorativos inspirados na luz do litoral nordestino, no deserto e no artesanal brasileiro. Não para decorar. Para pertencer.";
const ABOUT =
  "Marca de prints autorais e personalizados, vendidos a partir de Portugal. Site em português, inglês e espanhol.";

const HOME_TITLE = "Home";
const COLLECTIONS_TITLE = "Collections";
const SECTION_SITE = "Site";
const SECTION_SHOP = "Shop";
const SECTION_CONTACT = "Contact";
const SITEMAP_TITLE = "Sitemap";
const SITEMAP_PATH = "/sitemap.xml";
const EMAIL_TITLE = "Email";
const INSTAGRAM_TITLE = "Instagram";

const LANGUAGE_NAMES: Record<Language, string> = {
  pt: "Português",
  en: "English",
  es: "Español",
};

const TRAILING_SLASHES = /\/+$/;

const link = (title: string, url: string, note?: string) =>
  note ? `- [${title}](${url}): ${note}` : `- [${title}](${url})`;

export function buildLlmsTxt(siteUrl: string): string {
  const base = siteUrl.replace(TRAILING_SLASHES, "");
  const lines = [
    `# ${BRAND_NAME}`,
    "",
    `> ${SUMMARY}`,
    "",
    ABOUT,
    "",
    `## ${SECTION_SITE}`,
    "",
    ...SUPPORTED_LANGUAGES.map((lang) =>
      link(`${HOME_TITLE} (${LANGUAGE_NAMES[lang]})`, `${base}/${lang}`),
    ),
    link(SITEMAP_TITLE, `${base}${SITEMAP_PATH}`),
    "",
    `## ${SECTION_SHOP}`,
    "",
    ...SUPPORTED_LANGUAGES.map((lang) =>
      link(`${COLLECTIONS_TITLE} (${LANGUAGE_NAMES[lang]})`, `${base}${collectionIndexPath(lang)}`),
    ),
    "",
    `## ${SECTION_CONTACT}`,
    "",
    link(EMAIL_TITLE, `mailto:${EMAIL_ADDRESS}`),
    link(INSTAGRAM_TITLE, INSTAGRAM_URL),
    "",
  ];
  return lines.join("\n");
}
