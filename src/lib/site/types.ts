import type { Offer } from "@/lib/catalog/types";
import { LANGUAGE_LABELS, SUPPORTED_LANGUAGES, type Language } from "@/lib/language";

export { SUPPORTED_LANGUAGES, type Language };

/** Any JSON value (what a `jsonb` column holds), so server results stay serializable. */
export type JsonValue =
  string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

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
  /**
   * The language is part of the address (/pt, /en…), with `hreflang` in the sitemap. Only takes
   * effect once the public site serves those addresses (integration step).
   */
  inUrl: boolean;
};

export type SeoSettings = {
  title: Translatable;
  description: Translatable;
  /** Picture shown when a page is shared (Open Graph); null = the one in the code. */
  ogImage: { versionId: string } | null;
};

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

/** Labels of the header menu (the destinations are fixed: catalogue and anchors of the home page). */
export type NavigationSettings = {
  collections: Translatable;
  custom: Translatable;
  brand: Translatable;
  story: Translatable;
  headerCta: Translatable;
};

export type FooterSettings = { tagline: Translatable };

/** Texts used across the site: the button of each print card and the «close» of the lightbox. */
export type LabelsSettings = { printCta: Translatable; close: Translatable };

/** The groups of global settings (one row each in `site_settings`). */
export type SiteSettingsMap = {
  contacts: ContactsSettings;
  social: SocialSettings;
  languages: LanguagesSettings;
  seo_defaults: SeoSettings;
  message_templates: MessageTemplates;
  announcement: AnnouncementSettings;
  navigation: NavigationSettings;
  footer: FooterSettings;
  labels: LabelsSettings;
};

export type SettingKey = keyof SiteSettingsMap;

export const SETTING_KEYS = [
  "contacts",
  "social",
  "languages",
  "seo_defaults",
  "message_templates",
  "announcement",
  "navigation",
  "footer",
  "labels",
] as const satisfies readonly SettingKey[];

export const settingLabels: Record<SettingKey, string> = {
  contacts: "Contatos",
  social: "Redes sociais",
  languages: "Idiomas",
  seo_defaults: "SEO",
  message_templates: "Mensagens do WhatsApp",
  announcement: "Faixa de aviso",
  navigation: "Menu do cabeçalho",
  footer: "Rodapé",
  labels: "Textos gerais",
};

/** A group as stored, with the version used to save it without overwriting someone else's edit. */
export type SettingRecord<K extends SettingKey = SettingKey> = {
  key: K;
  value: SiteSettingsMap[K];
  version: number;
  updatedAt: string;
};

export type SiteSettingsRecords = { [K in SettingKey]: SettingRecord<K> };

/** What can change between two releases: each settings group and the two lists of the showcase. */
export type ChangeKey =
  | SettingKey
  | "showcase_collections"
  | "showcase_products"
  | "pages_home"
  | "pages_catalog"
  | "pages_custom"
  | "fairs"
  | "redirects"
  /** Only for issues about images (never a pending change of its own). */
  | "media";

export const changeLabels: Record<ChangeKey, string> = {
  ...settingLabels,
  showcase_collections: "Vitrine: coleções",
  showcase_products: "Vitrine: produtos",
  pages_home: "Página: Início",
  pages_catalog: "Página: Catálogo",
  pages_custom: "Páginas novas",
  fairs: "Próximas feiras",
  media: "Imagens",
  redirects: "Redirecionamentos",
};

/** Something to fix (blocks publishing) or to look at (does not). */
export type SiteIssue = {
  level: "error" | "warning";
  group: ChangeKey;
  message: string;
  /** The showcase item or page block the issue is about, when it is about one. */
  item?:
    | { kind: ListingKind; id: string }
    | { kind: "block"; page: string; type: string; id: string }
    | { kind: "page"; page: string }
    | { kind: "fair"; id: string };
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
  pendingChanges: ChangeKey[];
  /** Images the next publication will copy to the public space. */
  pendingMedia: number;
  issues: SiteIssue[];
  /** A release waiting for its time to go live (at most one). */
  scheduled: ScheduledRelease | null;
};

export type ScheduledRelease = {
  id: string;
  number: number;
  liveFrom: string;
  note: string | null;
};

export type SiteRelease = {
  id: string;
  number: number;
  changed: ChangeKey[];
  note: string | null;
  publishedAt: string;
  publishedByName: string | null;
  /** Number of the release this one brought back, when it is a revert. */
  sourceNumber: number | null;
  /** When it starts (or started) being public; later than `publishedAt` when scheduled. */
  liveFrom: string;
  cancelledAt: string | null;
  /** The release the site shows now. */
  isLive: boolean;
};

/** An image as kept in a release: the version of the library file and its size in pixels. */
export type PublishedImage = { versionId: string; width: number | null; height: number | null };

/** SEO of a page; empty texts use the SEO defaults. */
export type PageSeo = { title: Translatable; description: Translatable };

/** A page as published: its SEO and its visible blocks, in order. */
export type PublishedPage = {
  seo: PageSeo;
  blocks: { type: string; content: { [key: string]: JsonValue } }[];
};

/** Public addresses of an image (400 px and 1600 px copies) and the size of the large one. */
export type PublishedMedia = { small: string; large: string; width: number; height: number };

/** What the public site reads: the latest release. */
export type PublishedSite = {
  number: number;
  publishedAt: string;
  /** Every image the release uses, by library version (`versionId` in the content). */
  media: Record<string, PublishedMedia>;
  /** Old addresses and where they go now. */
  redirects: { from: string; to: string; status: 301 | 302 }[];
  settings: SiteSettingsMap;
  /** Null for releases made before the pages existed. */
  pages: { home: PublishedPage; catalog: PublishedPage } | null;
  /** New pages made of generic blocks (phase 6), each at `/slug`. */
  customPages: (PublishedPage & { key: string; slug: string; title: Translatable })[];
  /** Upcoming fairs marked for the site, as they were when published (the site hides past ones). */
  fairs: PublishedFair[];
  showcase: {
    collections: {
      id: string;
      slug: string;
      name: string;
      launchDate: string | null;
      featured: boolean;
      sortOrder: number;
      accent: Accent | null;
      description: Translatable;
      cover: PublishedImage | null;
    }[];
    products: {
      id: string;
      artCode: string;
      offer: Offer;
      /** Only when the collection is on the site too. */
      collectionId: string | null;
      featured: boolean;
      sortOrder: number;
      title: Translatable;
      text: Translatable;
      alt: Translatable;
      image: PublishedImage | null;
      price: { fromCents: number } | null;
    }[];
  };
};

/** Variables a message template may use. */
export const TEMPLATE_VARIABLES = ["print", "collection"] as const;

/** Words that go against the brand's tone of voice (AGENTS.md). Warned about, never blocked. */
export const OFF_TONE_WORDS = ["compre", "promoção", "promoções", "exclusivo", "exclusiva"];

// Catalog showcase (phase 2) ---------------------------------------------------------------------

export type ListingKind = "collection" | "product";

/** Brand colours a collection can be highlighted with, chosen by name (never a free colour). */
export const ACCENTS = ["terracota", "azul", "cacto", "amarelo", "argila"] as const;
export type Accent = (typeof ACCENTS)[number];

export const accentLabels: Record<Accent, string> = {
  terracota: "Terracota",
  azul: "Azul",
  cacto: "Verde cacto",
  amarelo: "Amarelo",
  argila: "Argila",
};

/** A collection as the showcase sees it: ERP facts (read-only) plus what the site shows. */
export type ShowcaseCollection = {
  id: string;
  name: string;
  slug: string;
  status: "draft" | "active" | "archived";
  launchDate: string | null;
  erpDescription: string | null;
  /** Whether it has a showcase entry (it may still be off the site). */
  listed: boolean;
  published: boolean;
  featured: boolean;
  sortOrder: number;
  accent: Accent | null;
  /** 0 while there is no entry. */
  version: number;
  /** As written in the CMS (empty pt = the ERP description). */
  descriptionRaw: Translatable;
  /** What the site would show. */
  description: Translatable;
  coverCustom: boolean;
  coverVersionId: string | null;
  coverWidth: number | null;
  coverHeight: number | null;
  productsActive: number;
  productsOnSite: number;
  /** Missing fields (`description.en`, `cover`…): the item cannot be published like this. */
  missing: string[];
  /** Temporary link to the cover's thumbnail. */
  coverUrl?: string | null;
};

export type ShowcaseProductRow = {
  id: string;
  name: string;
  artCode: string;
  status: "draft" | "active" | "archived";
  offer: Offer;
  categoryName: string;
  collectionId: string | null;
  collectionName: string | null;
  collectionOnSite: boolean;
  listed: boolean;
  published: boolean;
  featured: boolean;
  sortOrder: number;
  showPrice: boolean;
  version: number;
  title: Translatable;
  imageVersionId: string | null;
  missing: string[];
  /** Lowest price of the active variations; null without permission to see prices. */
  priceCents: number | null;
  imageUrl?: string | null;
};

export type ShowcaseProduct = Omit<ShowcaseProductRow, "title" | "sortOrder" | "imageUrl"> & {
  titleRaw: Translatable;
  textRaw: Translatable;
  altRaw: Translatable;
  /** Alternative text of the chosen image in the ERP gallery (used for pt when empty). */
  erpAlt: string | null;
  imageCustom: boolean;
  /** «From» price kept by the latest release, to tell when it is out of date. */
  publishedPriceCents: number | null;
};

export const SHOWCASE_STATES = ["all", "on_site", "off_site", "incomplete", "leaving"] as const;
export type ShowcaseState = (typeof SHOWCASE_STATES)[number];

export const showcaseStateLabels: Record<ShowcaseState, string> = {
  all: "Todos",
  on_site: "No site",
  off_site: "Fora do site",
  incomplete: "Incompletos",
  leaving: "Saem na próxima publicação",
};

const fieldLabels: Record<string, string> = {
  title: "título",
  text: "texto",
  alt: "texto alternativo",
  description: "descrição",
  image: "imagem",
  cover: "capa",
};

/** `title.en` → «título (English)». */
export const missingLabel = (field: string) => {
  const [name = "", lang] = field.split(".");
  const label = fieldLabels[name] ?? name;
  return lang ? `${label} (${LANGUAGE_LABELS[lang as Language] ?? lang})` : label;
};

// Pages and blocks (phase 3) ---------------------------------------------------------------------

/** The fixed pages; a new page (phase 6) has a generated key and its own address. */
export type SitePageKey = "home" | "catalog";

export const isFixedPage = (key: string): key is SitePageKey => key === "home" || key === "catalog";

export type SitePage = {
  key: string;
  kind: "fixed" | "custom";
  seo: PageSeo;
  /** New pages only: address (/slug), name and whether they go to the site. */
  slug: string | null;
  title: Translatable | null;
  published: boolean;
  version: number;
  updatedAt: string;
};

export type SiteBlock = {
  id: string;
  page: string;
  type: string;
  content: { [key: string]: JsonValue };
  visible: boolean;
  sortOrder: number;
  version: number;
  updatedAt: string;
};

// Public media (phase 4) -------------------------------------------------------------------------

export type SiteMediaItem = {
  versionId: string;
  title: string;
  /** `pending`: used by the working copy, copied to the public space at the next publication. */
  status: "active" | "revoked" | "pending";
  smallUrl: string | null;
  width: number | null;
  height: number | null;
  inDraft: boolean;
  inLatest: boolean;
  publishedAt: string | null;
  publishedByName: string | null;
  /** Signed thumbnail of the library, for images not public yet. */
  thumbUrl?: string | null;
};

// Redirects (phase 5) ----------------------------------------------------------------------------

export type SiteRedirect = {
  id: string;
  from: string;
  to: string;
  status: 301 | 302;
  note: string | null;
  version: number;
  updatedAt: string;
};

// Phase 6: upcoming fairs and custom print requests ------------------------------------------------

export type PublishedFair = {
  id: string;
  name: string;
  startsOn: string;
  endsOn: string;
  place: string;
  note: Translatable;
};

/** An edition of the fair agenda as the Site space sees it (only public fields). */
export type SiteFairListing = {
  fairId: string;
  name: string;
  edition: string | null;
  startsOn: string | null;
  endsOn: string | null;
  status: string;
  venue: string | null;
  published: boolean;
  place: string | null;
  note: Translatable;
  /** 0 while it was never saved. */
  version: number;
  /** Confirmed and not ended: goes to the site when marked. */
  eligible: boolean;
};

export const REQUEST_STATUSES = ["new", "contacted", "converted", "discarded"] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const requestStatusLabels: Record<RequestStatus, string> = {
  new: "Novo",
  contacted: "Em conversa",
  converted: "Cliente criado",
  discarded: "Descartado",
};

export type SiteCustomRequest = {
  id: string;
  number: number;
  name: string;
  email: string | null;
  phone: string | null;
  language: Language;
  message: string;
  printRef: string | null;
  status: RequestStatus;
  internalNote: string | null;
  customerId: string | null;
  customerName: string | null;
  createdAt: string;
  handledAt: string | null;
  handledByName: string | null;
  version: number;
};

// States on the site ------------------------------------------------------------------------------

/**
 * Where an item stands, the same words everywhere (docs/site-ux-audit.md, 5):
 * `off` not marked · `marked` enters at the next publication · `live` in the release the site
 * shows · `leaving` live, but it leaves at the next publication.
 */
export type SiteState = "off" | "marked" | "live" | "leaving";

/** The items in the release the site shows now, by kind (ids; pages by key). */
export type LiveIds = {
  collection: string[];
  product: string[];
  fair: string[];
  page: string[];
};

export const emptyLiveIds = (): LiveIds => ({ collection: [], product: [], fair: [], page: [] });
