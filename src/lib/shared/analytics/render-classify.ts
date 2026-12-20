import { StoreRoute, toInternalPath } from "@/lib/shared/content/store-paths";
import { SUPPORTED_LANGUAGES } from "@/lib/shared/language";
import { ISO_COUNTRY_CODES } from "./country-codes";
import { classifyCity } from "./render-city";
import {
  RENDER_HOST_SOURCES,
  RENDER_RULE_VERSION,
  RenderActor,
  RenderCountryBucket,
  RenderKind,
  RenderSource,
  UtmMedium,
  UtmSource,
} from "./render-constants";
import {
  AI_ASSISTANT_HOSTS,
  AI_CRAWLER_AGENTS,
  AI_USER_FETCH_AGENTS,
  GENERIC_AUTOMATION_AGENTS,
  GOOGLE_SEARCH_HOST,
  GOOGLE_SEARCH_PATTERN,
  IN_APP_AGENT_TOKENS,
  MESSAGING_HOSTS,
  PINTEREST_HOST,
  PINTEREST_PATTERN,
  SEARCH_BOT_AGENTS,
  SEARCH_HOSTS,
  SOCIAL_HOSTS,
} from "./render-rules";

export type RenderInput = {
  url: string;
  userAgent: string | null;
  referer: string | null;
  country: string | null;
  city?: unknown;
  status: number;
};

export type RenderEvent = {
  kind: RenderKind;
  country: string;
  city: string;
  language: string;
  productId: string | null;
  collectionSlug: string | null;
  actor: RenderActor;
  source: RenderSource;
  refHost: string;
  utmSource: string;
  utmMedium: string;
  ruleVersion: number;
};

const NOT_FOUND_STATUS = 404;
const UNKNOWN_LANGUAGE = "und";
const WWW_PREFIX = "www.";
const UTM_SOURCE_PARAM = "utm_source";
const UTM_MEDIUM_PARAM = "utm_medium";
const HTTP_PROTOCOLS: readonly string[] = ["http:", "https:"];
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SLUG_PATTERN = /^[a-z0-9-]{1,80}$/;
const HOST_PATTERN = /^[a-z0-9.-]{1,60}$/;

const RouteSegment = {
  Collection: "collection",
  Product: "product",
} as const;

const NOINDEX_SEGMENTS: readonly string[] = ["newsletter", "shop"];

const NOINDEX_ROUTES: readonly string[] = [
  StoreRoute.Bag,
  StoreRoute.Checkout,
  StoreRoute.Thanks,
  StoreRoute.Track,
  StoreRoute.Account,
];

const PAID_MEDIA: readonly string[] = [UtmMedium.Cpc, UtmMedium.Paid];
const MESSAGING_UTM_SOURCES: readonly string[] = [UtmSource.WhatsApp, UtmSource.Newsletter];
const AI_UTM_SOURCES: readonly string[] = [
  UtmSource.ChatGpt,
  UtmSource.Perplexity,
  UtmSource.Claude,
  UtmSource.Gemini,
];

const SOCIAL_UTM_SOURCES: readonly string[] = [
  UtmSource.Facebook,
  UtmSource.Instagram,
  UtmSource.Pinterest,
  UtmSource.TikTok,
];
const SEARCH_UTM_SOURCES: readonly string[] = [
  UtmSource.Google,
  UtmSource.Bing,
  UtmSource.DuckDuckGo,
];

const includesAny = (value: string, tokens: readonly string[]): boolean =>
  tokens.some((token) => value.includes(token));

export const classifyActor = (userAgent: string | null): RenderActor => {
  const agent = (userAgent ?? "").trim().toLowerCase();
  if (agent === "") return RenderActor.AutomatedUnknown;
  if (includesAny(agent, AI_USER_FETCH_AGENTS)) return RenderActor.AiUserFetch;
  if (includesAny(agent, AI_CRAWLER_AGENTS)) return RenderActor.AiCrawler;
  if (includesAny(agent, SEARCH_BOT_AGENTS)) return RenderActor.SearchBot;
  if (includesAny(agent, GENERIC_AUTOMATION_AGENTS)) return RenderActor.AutomatedUnknown;
  return RenderActor.LikelyHuman;
};

const KEPT_COUNTRY_BUCKETS: readonly string[] = [
  RenderCountryBucket.Unknown,
  RenderCountryBucket.Tor,
];

export const classifyCountry = (raw: string | null): string => {
  const value = (raw ?? "").trim();
  if (ISO_COUNTRY_CODES.has(value) || KEPT_COUNTRY_BUCKETS.includes(value)) return value;
  return RenderCountryBucket.Missing;
};

const stripWww = (host: string): string =>
  host.startsWith(WWW_PREFIX) ? host.slice(WWW_PREFIX.length) : host;

const hostOf = (value: string | null): string | null => {
  if (!value) return null;
  try {
    const parsed = new URL(value);
    if (!HTTP_PROTOCOLS.includes(parsed.protocol)) return null;
    const host = stripWww(parsed.hostname.toLowerCase().replace(/\.$/, ""));
    return host === "" ? null : host;
  } catch {
    return null;
  }
};

const listedHost = (host: string, list: readonly string[]): string | null =>
  list.find((entry) => host === entry || host.endsWith(`.${entry}`)) ?? null;

const UTM_SOURCE_ALIASES: Record<string, string> = {
  "chatgpt.com": UtmSource.ChatGpt,
  "chat.openai.com": UtmSource.ChatGpt,
  openai: UtmSource.ChatGpt,
  "perplexity.ai": UtmSource.Perplexity,
  "claude.ai": UtmSource.Claude,
  "gemini.google.com": UtmSource.Gemini,
  "google.com": UtmSource.Google,
  "bing.com": UtmSource.Bing,
  "duckduckgo.com": UtmSource.DuckDuckGo,
  "facebook.com": UtmSource.Facebook,
  fb: UtmSource.Facebook,
  ig: UtmSource.Instagram,
  "instagram.com": UtmSource.Instagram,
  "pinterest.com": UtmSource.Pinterest,
  "tiktok.com": UtmSource.TikTok,
  wa: UtmSource.WhatsApp,
  "whatsapp.com": UtmSource.WhatsApp,
};

const allowlisted = (
  raw: string | null,
  allowed: Record<string, string>,
  other: string,
  aliases: Record<string, string> = {},
): string => {
  const trimmed = (raw ?? "").trim().toLowerCase();
  if (trimmed === "") return "";
  const value = aliases[stripWww(trimmed)] ?? trimmed;
  return Object.values(allowed).includes(value) ? value : other;
};

type HostMatch = { source: RenderSource; host: string };

const matchHost = (host: string): HostMatch | null => {
  const groups: [RenderSource, readonly string[]][] = [
    [RenderSource.AiAssistant, AI_ASSISTANT_HOSTS],
    [RenderSource.Messaging, MESSAGING_HOSTS],
    [RenderSource.Search, SEARCH_HOSTS],
    [RenderSource.Social, SOCIAL_HOSTS],
  ];
  for (const [source, list] of groups) {
    const entry = listedHost(host, list);
    if (entry) return { source, host: entry };
  }
  if (GOOGLE_SEARCH_PATTERN.test(host)) {
    return { source: RenderSource.Search, host: GOOGLE_SEARCH_HOST };
  }
  if (PINTEREST_PATTERN.test(host)) return { source: RenderSource.Social, host: PINTEREST_HOST };
  return null;
};

type SourceResult = { source: RenderSource; refHost: string };

const inAppMatchOf = (userAgent: string | null): HostMatch | null => {
  const agent = (userAgent ?? "").toLowerCase();
  const entry = IN_APP_AGENT_TOKENS.find(([token]) => agent.includes(token));
  return entry ? { source: RenderSource.Social, host: entry[2] } : null;
};

const classifySource = (
  referer: string | null,
  requestHost: string | null,
  utmSource: string,
  utmMedium: string,
  userAgent: string | null,
): SourceResult => {
  const host = hostOf(referer);
  if (host !== null && host === requestHost) return { source: RenderSource.Internal, refHost: "" };
  const hostMatch = host === null ? null : matchHost(host);
  const match = hostMatch ?? (host === null ? inAppMatchOf(userAgent) : null);
  let source: RenderSource;
  if (PAID_MEDIA.includes(utmMedium)) source = RenderSource.Paid;
  else if (utmMedium === UtmMedium.Email || MESSAGING_UTM_SOURCES.includes(utmSource))
    source = RenderSource.Messaging;
  else if (match) source = match.source;
  else if (AI_UTM_SOURCES.includes(utmSource)) source = RenderSource.AiAssistant;
  else if (SOCIAL_UTM_SOURCES.includes(utmSource) || utmMedium === UtmMedium.Social)
    source = RenderSource.Social;
  else if (SEARCH_UTM_SOURCES.includes(utmSource)) source = RenderSource.Search;
  else if (host !== null) source = RenderSource.Referral;
  else source = RenderSource.Direct;
  const keepHost = match !== null && match.source === source && HOST_PATTERN.test(match.host);
  return { source, refHost: keepHost ? match.host : "" };
};

type RouteInfo = {
  kind: RenderKind;
  language: string;
  productId: string | null;
  collectionSlug: string | null;
};

const isSupportedLanguage = (value: string | undefined): value is string =>
  SUPPORTED_LANGUAGES.some((code) => code === value);

const classifyRoute = (pathname: string, status: number): RouteInfo => {
  const [, first = "", second = "", third = ""] = toInternalPath(pathname).split("/");
  const language = isSupportedLanguage(first) ? first : UNKNOWN_LANGUAGE;
  const route: RouteInfo = {
    kind: RenderKind.Other,
    language,
    productId: null,
    collectionSlug: null,
  };
  if (status === NOT_FOUND_STATUS) return { ...route, kind: RenderKind.NotFound };
  if (first === "" && second === "") return { ...route, kind: RenderKind.Home };
  if (isSupportedLanguage(first) && second === RouteSegment.Collection && third === "")
    return { ...route, kind: RenderKind.CollectionIndex };
  if (isSupportedLanguage(first) && second === RouteSegment.Collection)
    return {
      ...route,
      kind: RenderKind.Collection,
      collectionSlug: SLUG_PATTERN.test(third) ? third : null,
    };
  if (isSupportedLanguage(first) && second === RouteSegment.Product && third !== "") {
    return {
      ...route,
      kind: RenderKind.Product,
      productId: UUID_PATTERN.test(third.toLowerCase()) ? third.toLowerCase() : null,
    };
  }
  if (
    NOINDEX_SEGMENTS.includes(first) ||
    (isSupportedLanguage(first) && NOINDEX_ROUTES.includes(second))
  )
    return { ...route, kind: RenderKind.Noindex };
  if (status >= 200 && status < 300) return { ...route, kind: RenderKind.CmsPage };
  return route;
};

export type ProductSlugRef = { language: string; slug: string };

export const productSlugRefOf = (rawUrl: string): ProductSlugRef | null => {
  let pathname: string;
  try {
    pathname = new URL(rawUrl).pathname;
  } catch {
    return null;
  }
  const [, language = "", segment = "", ref = ""] = toInternalPath(pathname).split("/");
  const slug = ref.toLowerCase();
  if (!isSupportedLanguage(language) || segment !== RouteSegment.Product) return null;
  if (UUID_PATTERN.test(slug) || !SLUG_PATTERN.test(slug)) return null;
  return { language, slug };
};

export const classifyRender = (input: RenderInput): RenderEvent | null => {
  let url: URL;
  try {
    url = new URL(input.url);
  } catch {
    return null;
  }
  const route = classifyRoute(url.pathname, input.status);
  const actor = classifyActor(input.userAgent);
  const human = actor === RenderActor.LikelyHuman;
  const utmSource = allowlisted(
    url.searchParams.get(UTM_SOURCE_PARAM),
    UtmSource,
    UtmSource.Other,
    UTM_SOURCE_ALIASES,
  );
  const utmMedium = allowlisted(url.searchParams.get(UTM_MEDIUM_PARAM), UtmMedium, UtmMedium.Other);
  const { source, refHost } = classifySource(
    input.referer,
    stripWww(url.hostname.toLowerCase()),
    utmSource,
    utmMedium,
    input.userAgent,
  );
  const keepHost = human && RENDER_HOST_SOURCES.includes(source);
  return {
    ...route,
    country: classifyCountry(input.country),
    city: classifyCity(input.city),
    actor,
    source,
    refHost: keepHost ? refHost : "",
    utmSource: human ? utmSource : "",
    utmMedium: human ? utmMedium : "",
    ruleVersion: RENDER_RULE_VERSION,
  };
};
