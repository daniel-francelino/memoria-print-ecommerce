import type { Offer, ValueOf } from "@/lib/shared/enums";
import type { RichTranslatable } from "./richtext";
import { LANGUAGE_LABELS, SUPPORTED_LANGUAGES, type Language } from "@/lib/shared/language";

export const LayoutRegion = {
  Header: "header",
  Footer: "footer",
} as const;
export type LayoutRegion = ValueOf<typeof LayoutRegion>;

export { SUPPORTED_LANGUAGES, type Language };

export type JsonValue =
  string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

export type Translatable = Record<Language, string>;

export const emptyTranslatable = (): Translatable => ({ pt: "", en: "", es: "" });

export type ContactsSettings = { whatsapp: string; email: string; siteUrl: string };

export type SocialSettings = { instagram: string; pinterest: string; tiktok: string };

export type LanguagesSettings = {
  active: Language[];
  fallback: Language;
  inUrl: boolean;
};

export type SeoSettings = {
  title: Translatable;
  description: Translatable;
  ogImage: { versionId: string } | null;
};

export type MessageTemplates = {
  generic: Translatable;
  custom: Translatable;
  perPrint: Translatable;
};

export type AnnouncementSettings = {
  enabled: boolean;
  text: Translatable;
  startsOn: string | null;
  endsOn: string | null;
};

export type FooterSettings = { tagline: Translatable };

export type LabelsSettings = { printCta: Translatable; close: Translatable };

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

export type SettingRecord<K extends SettingKey = SettingKey> = {
  key: K;
  value: SiteSettingsMap[K];
  version: number;
  updatedAt: string;
};

export type SiteSettingsRecords = { [K in SettingKey]: SettingRecord<K> };

export type ChangeKey =
  | SettingKey
  | "showcase_collections"
  | "showcase_products"
  | "pages"
  | "menus"
  | "layouts"
  | "fairs"
  | "redirects"
  | "media";

export const changeLabels: Record<ChangeKey, string> = {
  ...settingLabels,
  showcase_collections: "Vitrine: coleções",
  showcase_products: "Vitrine: produtos",
  pages: "Páginas",
  menus: "Menus",
  layouts: "Cabeçalhos e rodapés",
  fairs: "Próximas feiras",
  media: "Imagens",
  redirects: "Redirecionamentos",
};

export type SiteIssue = {
  level: "error" | "warning";
  group: ChangeKey;
  message: string;
  item?:
    | { kind: ListingKind; id: string }
    | { kind: "block"; pageId: string; blockId: string }
    | { kind: "page"; pageId: string }
    | { kind: "menu"; id: string }
    | { kind: "layout"; id: string }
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
  draftHash: string;
  pendingChanges: ChangeKey[];
  pendingMedia: number;
  issues: SiteIssue[];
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
  sourceNumber: number | null;
  liveFrom: string;
  cancelledAt: string | null;
  isLive: boolean;
};

export type PublishedImage = { versionId: string; width: number | null; height: number | null };

export type PageSeo = {
  title: Translatable;
  description: Translatable;
  ogImage?: { versionId: string } | null;
  noindex?: boolean;
};

export const pageSeo = (seo: Partial<PageSeo> | null | undefined): PageSeo => ({
  title: seo?.title ?? emptyTranslatable(),
  description: seo?.description ?? emptyTranslatable(),
  ogImage: seo?.ogImage ?? null,
  noindex: seo?.noindex ?? false,
});

export type PublishedBlock = {
  id: string;
  component: string;
  schemaVersion: number;
  shared: boolean;
  name: string | null;
  content: { [key: string]: JsonValue };
  appearance: { [key: string]: JsonValue };
  anchor: string | null;
};

export type PublishedPage = {
  id: string;
  systemKey: SystemKey | null;
  parentId: string | null;
  slug: Translatable;
  paths: Record<Language, string>;
  title: Translatable;
  seo: Partial<PageSeo>;
  headerId: string | null;
  footerId: string | null;
  blocks: PublishedBlock[];
};

export type PublishedMenu = {
  id: string;
  name: string;
  items: { id: string; parentId: string | null; label: Translatable; link: JsonValue }[];
};

export type PublishedLayout = {
  id: string;
  region: LayoutRegion;
  component: string;
  schemaVersion: number;
  name: string;
  content: { [key: string]: JsonValue };
  isDefault: boolean;
};

export type PublishedMedia = { small: string; large: string; width: number; height: number };

export type PublishedContentBlock = {
  id: string;
  kind: "details" | "learn_more" | "comparison" | "size_guide";
  title: Translatable | null;
  body: { [key: string]: JsonValue };
  imageAlt: Translatable;
  image: PublishedImage | null;
  images: { versionId: string }[];
};

export type PublishedCategoryBlocks = {
  details: string | null;
  learnMore: string | null;
  comparison: string | null;
  sizeGuide: string | null;
};

export type PublishedSite = {
  number: number;
  publishedAt: string;
  media: Record<string, PublishedMedia>;
  redirects: { from: string; to: string; status: 301 | 302 }[];
  settings: SiteSettingsMap;
  menus: PublishedMenu[];
  layouts: PublishedLayout[];
  pages: PublishedPage[];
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
      collectionId: string | null;
      categoryId?: string | null | undefined;
      featured: boolean;
      sortOrder: number;
      title: Translatable;
      text: Translatable;
      alt: Translatable;
      description?: RichTranslatable | undefined;
      image: PublishedImage | null;
      price: { fromCents: number } | null;
    }[];
    blocks?: PublishedContentBlock[] | undefined;
    categoryBlocks?: Record<string, PublishedCategoryBlocks> | undefined;
  };
};

export const TEMPLATE_VARIABLES = ["print", "collection"] as const;

export const OFF_TONE_WORDS = ["compre", "promoção", "promoções", "exclusivo", "exclusiva"];

export type ListingKind = "collection" | "product";

export const ACCENTS = ["terracota", "azul", "cacto", "amarelo", "argila"] as const;
export type Accent = (typeof ACCENTS)[number];

export const accentLabels: Record<Accent, string> = {
  terracota: "Terracota",
  azul: "Azul",
  cacto: "Verde cacto",
  amarelo: "Amarelo",
  argila: "Argila",
};

export type ShowcaseCollection = {
  id: string;
  name: string;
  slug: string;
  status: "draft" | "active" | "archived";
  launchDate: string | null;
  erpDescription: string | null;
  listed: boolean;
  published: boolean;
  featured: boolean;
  sortOrder: number;
  accent: Accent | null;
  version: number;
  descriptionRaw: Translatable;
  description: Translatable;
  coverCustom: boolean;
  coverVersionId: string | null;
  coverWidth: number | null;
  coverHeight: number | null;
  productsActive: number;
  productsOnSite: number;
  missing: string[];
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
  priceCents: number | null;
  imageUrl?: string | null;
};

export type ShowcaseProduct = Omit<ShowcaseProductRow, "title" | "sortOrder" | "imageUrl"> & {
  titleRaw: Translatable;
  textRaw: Translatable;
  altRaw: Translatable;
  descriptionRaw: JsonValue | null;
  erpAlt: string | null;
  imageCustom: boolean;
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

export const missingLabel = (field: string) => {
  const [name = "", lang] = field.split(".");
  const label = fieldLabels[name] ?? name;
  return lang ? `${label} (${LANGUAGE_LABELS[lang as Language] ?? lang})` : label;
};

export const SystemKey = {
  Home: "home",
  Catalog: "catalog",
} as const;
export type SystemKey = ValueOf<typeof SystemKey>;

export type SitePage = {
  id: string;
  systemKey: SystemKey | null;
  parentId: string | null;
  slug: Translatable;
  title: Translatable;
  seo: PageSeo;
  headerId: string | null;
  footerId: string | null;
  marked: boolean;
  sortOrder: number;
  version: number;
  updatedAt: string;
  paths: Record<Language, string>;
  blockCount: number;
};

export type SiteBlock = {
  id: string;
  component: string;
  schemaVersion: number;
  name: string | null;
  scope: "page" | "shared";
  content: { [key: string]: JsonValue };
  appearance: { [key: string]: JsonValue };
  anchor: string | null;
  version: number;
  updatedAt: string;
};

export type PlacedBlock = SiteBlock & { visible: boolean; sortOrder: number; usedIn: number };

export type SiteMenuItem = {
  id: string;
  parentId: string | null;
  label: Translatable;
  link: JsonValue;
  visible: boolean;
};

export type SiteMenu = {
  id: string;
  name: string;
  version: number;
  updatedAt: string;
  items: SiteMenuItem[];
  usedBy: number;
};

export type SiteLayout = {
  id: string;
  region: LayoutRegion;
  component: string;
  schemaVersion: number;
  name: string;
  content: { [key: string]: JsonValue };
  isDefault: boolean;
  version: number;
  updatedAt: string;
  usedBy: number;
};

export type SiteMediaItem = {
  versionId: string;
  title: string;
  status: "active" | "revoked" | "pending";
  smallUrl: string | null;
  width: number | null;
  height: number | null;
  inDraft: boolean;
  inLatest: boolean;
  publishedAt: string | null;
  publishedByName: string | null;
  thumbUrl?: string | null;
};

export type SiteRedirect = {
  id: string;
  from: string;
  to: string;
  status: 301 | 302;
  note: string | null;
  version: number;
  updatedAt: string;
};

export type PublishedFair = {
  id: string;
  name: string;
  startsOn: string;
  endsOn: string;
  place: string;
  note: Translatable;
};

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
  version: number;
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

export type SiteState = "off" | "marked" | "live" | "leaving";

export type LiveIds = {
  collection: string[];
  product: string[];
  fair: string[];
  page: string[];
};

export const emptyLiveIds = (): LiveIds => ({ collection: [], product: [], fair: [], page: [] });
