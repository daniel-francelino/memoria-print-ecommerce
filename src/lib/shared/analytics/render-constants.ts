import type { ValueOf } from "@/lib/shared/enums";

export { CheckoutState } from "@/lib/shared/shop/types";

export const RENDER_RULE_VERSION = 1;

export const RenderKind = {
  Home: "home",
  CollectionIndex: "collection_index",
  Collection: "collection",
  Product: "product",
  CmsPage: "cms_page",
  Noindex: "noindex",
  NotFound: "not_found",
  Other: "other",
} as const;
export type RenderKind = ValueOf<typeof RenderKind>;

export const RenderItemKind = {
  Collection: "collection",
  Product: "product",
} as const;
export type RenderItemKind = ValueOf<typeof RenderItemKind>;

export const RenderActor = {
  LikelyHuman: "likely_human",
  SearchBot: "search_bot",
  AiCrawler: "ai_crawler",
  AiUserFetch: "ai_user_fetch",
  AutomatedUnknown: "automated_unknown",
} as const;
export type RenderActor = ValueOf<typeof RenderActor>;

export const RenderSource = {
  Direct: "direct",
  Search: "search",
  Social: "social",
  AiAssistant: "ai_assistant",
  Messaging: "messaging",
  Paid: "paid",
  Referral: "referral",
  Internal: "internal",
} as const;
export type RenderSource = ValueOf<typeof RenderSource>;

export const UtmSource = {
  Google: "google",
  Bing: "bing",
  DuckDuckGo: "duckduckgo",
  Facebook: "facebook",
  Instagram: "instagram",
  Pinterest: "pinterest",
  TikTok: "tiktok",
  ChatGpt: "chatgpt",
  Perplexity: "perplexity",
  Claude: "claude",
  Gemini: "gemini",
  Newsletter: "newsletter",
  WhatsApp: "whatsapp",
  Other: "other",
} as const;
export type UtmSource = ValueOf<typeof UtmSource>;

export const UtmMedium = {
  Cpc: "cpc",
  Paid: "paid",
  Email: "email",
  Social: "social",
  Referral: "referral",
  Organic: "organic",
  Other: "other",
} as const;
export type UtmMedium = ValueOf<typeof UtmMedium>;

export const AnalyticsCounterEvent = {
  ProductView: "product_view",
  AddToBag: "add_to_bag",
  AccountGateSeen: "account_gate_seen",
  AccountGateDone: "account_gate_done",
} as const;
export type AnalyticsCounterEvent = ValueOf<typeof AnalyticsCounterEvent>;

export const RENDER_REF_HOST_MAX = 60;
export const RenderCountryBucket = {
  Unknown: "XX",
  Tor: "T1",
  Missing: "ZZ",
} as const;
export type RenderCountryBucket = ValueOf<typeof RenderCountryBucket>;

export const RenderCityBucket = {
  Unknown: "~unknown",
  Other: "~other",
} as const;
export type RenderCityBucket = ValueOf<typeof RenderCityBucket>;

export const CityColumn = {
  Person: "person",
  Bots: "bots",
} as const;
export type CityColumn = ValueOf<typeof CityColumn>;

export const CITY_MAX_LENGTH = 60;
export const CITY_MIN_WINDOW_DAYS = 7;
export const CITY_CAP_PER_COUNTRY_DAY = 25;
export const RENDER_COUNTRY_HEADER = "cf-ipcountry";
export const RENDER_UNKNOWN_COUNTRY = RenderCountryBucket.Unknown;
export const RENDER_HOST_SOURCES: readonly RenderSource[] = [
  RenderSource.Search,
  RenderSource.Social,
  RenderSource.AiAssistant,
  RenderSource.Messaging,
];
