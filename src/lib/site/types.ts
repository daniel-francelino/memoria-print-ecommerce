import { SUPPORTED_LANGUAGES, type Language } from "@/lib/language";

export { SUPPORTED_LANGUAGES, type Language };

/** A text written in each language of the site. `pt` is the reference language. */
export type Translatable = Record<Language, string>;

export const emptyTranslatable = (): Translatable => ({ pt: "", en: "", es: "" });

export type ContactsSettings = { whatsapp: string; email: string; siteUrl: string };

export type SocialSettings = { instagram: string; pinterest: string; tiktok: string };

export type LanguagesSettings = {
  /** Languages the site offers. Always includes `pt`. */
  active: Language[];
  /** Language shown when the visitor's browser language is not active. */
  fallback: Language;
};

export type SeoSettings = { title: Translatable; description: Translatable };

export type MessageTemplates = {
  generic: Translatable;
  custom: Translatable;
  /** Message of the "Quero este print" button; `{{print}}` becomes the print's title. */
  perPrint: Translatable;
};

export type AnnouncementSettings = {
  enabled: boolean;
  text: Translatable;
  /** `aaaa-mm-dd`, inclusive; null means no limit. */
  startsOn: string | null;
  endsOn: string | null;
};

/** The groups of global settings (one row each in `site_settings`). */
export type SiteSettingsMap = {
  contacts: ContactsSettings;
  social: SocialSettings;
  languages: LanguagesSettings;
  seo_defaults: SeoSettings;
  message_templates: MessageTemplates;
  announcement: AnnouncementSettings;
};

export type SettingKey = keyof SiteSettingsMap;

export const SETTING_KEYS = [
  "contacts",
  "social",
  "languages",
  "seo_defaults",
  "message_templates",
  "announcement",
] as const satisfies readonly SettingKey[];

export const settingLabels: Record<SettingKey, string> = {
  contacts: "Contatos",
  social: "Redes sociais",
  languages: "Idiomas",
  seo_defaults: "SEO",
  message_templates: "Mensagens do WhatsApp",
  announcement: "Faixa de aviso",
};

/** A group as stored, with the version used to save it without overwriting someone else's edit. */
export type SettingRecord<K extends SettingKey = SettingKey> = {
  key: K;
  value: SiteSettingsMap[K];
  version: number;
  updatedAt: string;
};

export type SiteSettingsRecords = { [K in SettingKey]: SettingRecord<K> };

/** Something to fix (blocks publishing) or to look at (does not). */
export type SiteIssue = {
  level: "error" | "warning";
  group: SettingKey;
  message: string;
};

export type SiteOverview = {
  latest: {
    id: string;
    number: number;
    publishedAt: string;
    publishedByName: string | null;
    note: string | null;
  } | null;
  releasesCount: number;
  /** Hash of the working copy, sent back when publishing. */
  draftHash: string;
  /** Groups that differ from the latest release. */
  pendingChanges: SettingKey[];
  issues: SiteIssue[];
};

export type SiteRelease = {
  id: string;
  number: number;
  changed: SettingKey[];
  note: string | null;
  publishedAt: string;
  publishedByName: string | null;
  /** Number of the release this one brought back, when it is a revert. */
  sourceNumber: number | null;
};

/** What the public site reads: the latest release. */
export type PublishedSite = {
  number: number;
  publishedAt: string;
  settings: SiteSettingsMap;
};

/** Variables a message template may use. */
export const TEMPLATE_VARIABLES = ["print", "collection"] as const;

/** Words that go against the brand's tone of voice (AGENTS.md). Warned about, never blocked. */
export const OFF_TONE_WORDS = ["compre", "promoção", "promoções", "exclusivo", "exclusiva"];
