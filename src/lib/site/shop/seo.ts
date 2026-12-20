import { EMAIL_ADDRESS } from "@/lib/shared/contact";
import { escapeXml } from "@/lib/shared/content/sitemap";
import { X_DEFAULT, withXDefault, type HreflangLink } from "@/lib/shared/hreflang";
import { resolveBaseUrl } from "@/lib/shared/site-url";
import { SUPPORTED_LANGUAGES, type Language } from "@/lib/shared/content/types";
import { REVIEW_MIN_COUNT_FOR_AVERAGE } from "@/lib/shared/reviews/constants";
import { PAGE_FIRST } from "@/lib/site/shop/catalog-pagination";
import { clampSeoTitle, composeSeoDescription, composeSeoTitle } from "@/lib/site/shop/seo-text";
import { collectionIndexPath, collectionPath, productPath } from "@/lib/site/shop/shop-paths";
import type {
  PtProductSlugs,
  PublicMarket,
  SitemapProductSlugs,
} from "@/lib/site/shop/catalog-types";

const SEO_LANGUAGE = "pt";
export const BRAND_NAME = "Memoria Print";
export const JSON_LD_TYPE = "application/ld+json";
export const ROBOTS_NOINDEX_FOLLOW = "noindex,follow";
export const PRODUCT_LANGUAGE_READY: Record<Language, boolean> = { pt: true, en: true, es: true };
const SEARCH_TERM_PLACEHOLDER = "search_term_string";
const SCHEMA_CONTEXT = "https://schema.org";
const DEFAULT_FRACTION_DIGITS = 2;
const OG_TYPE_WEBSITE = "website";
const OG_TYPE_PRODUCT = "product";
const TWITTER_CARD_LARGE = "summary_large_image";
const TWITTER_CARD_SMALL = "summary";
const OG_LOCALE: Record<Language, string> = { pt: "pt_PT", en: "en_US", es: "es_ES" };
const SCHEMA_IN_STOCK = "https://schema.org/InStock";
const SCHEMA_NEW_CONDITION = "https://schema.org/NewCondition";
export const LOGO_PATH = "/favicon.png";
const AREA_SERVED = "PT";
const CONTACT_TYPE_SUPPORT = "customer support";
export const OgType = { Website: OG_TYPE_WEBSITE, Product: OG_TYPE_PRODUCT } as const;
export type OgType = (typeof OgType)[keyof typeof OgType];

export { X_DEFAULT, resolveBaseUrl, type HreflangLink };
export type ShopSeo = {
  canonical: string;
  alternates: HreflangLink[];
  title: string | null;
  description: string | null;
  jsonLd: string | null;
  noindex: boolean;
  image: string | null;
  ogType: OgType | null;
  language: Language | null;
  pageLabel?: string | null | undefined;
  titleDescriptor?: string | null | undefined;
};
export type ShopHead = {
  meta: Record<string, string>[];
  links: { rel: string; href: string; hrefLang?: string }[];
  scripts: { type: string; children: string }[];
};
export type ShopSeoInput = {
  base: string;
  markets: PublicMarket[];
  productsByMarket: Record<string, SitemapProductSlugs[]>;
  collectionSlugs: string[];
};
export type BreadcrumbLabels = { home: string; collections: string };
export type JsonLdBreadcrumb = {
  base: string;
  language: Language;
  labels: BreadcrumbLabels;
  collection?: { name: string; slug: string } | undefined;
  product?: { name: string; slug: string } | undefined;
};
export type JsonLdProduct = {
  base: string;
  language: Language;
  currency: string;
  url?: string | undefined;
  rating?: { ratingValue: number; reviewCount: number } | null | undefined;
  product: {
    name: string;
    slugs: PtProductSlugs;
    description: string | null;
    variants: { priceCents: number; sku: string }[];
    images?: { url: string }[] | undefined;
  };
};

export const shopUrl = (
  base: string,
  options: {
    productSlug?: string | undefined;
    page?: number | undefined;
    language?: Language | undefined;
    collectionSlug?: string | undefined;
  },
): string => {
  const language = options.language ?? SEO_LANGUAGE;
  const path = options.productSlug
    ? productPath(language, encodeURIComponent(options.productSlug))
    : options.collectionSlug
      ? collectionPath(language, encodeURIComponent(options.collectionSlug))
      : collectionIndexPath(language);
  const params = new URLSearchParams();
  if (options.page && options.page > 1) params.set("page", String(options.page));
  const query = params.size > 0 ? `?${params.toString()}` : "";
  return `${base.replace(/\/+$/, "")}${path}${query}`;
};

export const buildCatalogAlternates = (
  base: string,
  collectionSlug: string | undefined,
  page?: number | undefined,
): HreflangLink[] =>
  withXDefault(
    SUPPORTED_LANGUAGES.map((language) => ({
      hreflang: language,
      href: shopUrl(base, { language, collectionSlug, page }),
    })),
  );

export const resolveSeoPage = (
  requested: number | undefined,
  refined: boolean,
  last: number,
): number => (refined ? PAGE_FIRST : Math.min(Math.max(PAGE_FIRST, requested ?? PAGE_FIRST), last));

export const catalogPageLinks = (
  base: string,
  language: Language,
  collectionSlug: string | undefined,
  page: number,
): { canonical: string; alternates: HreflangLink[] } => {
  const pageParam = page > PAGE_FIRST ? page : undefined;
  return {
    canonical: shopUrl(base, { language, collectionSlug, page: pageParam }),
    alternates: buildCatalogAlternates(base, collectionSlug, pageParam),
  };
};

export const productSlugOf = (slugs: PtProductSlugs, language: Language): string =>
  slugs[language] ?? slugs.pt;

export const productUrl = (base: string, slugs: PtProductSlugs, language: Language): string =>
  shopUrl(base, { language, productSlug: productSlugOf(slugs, language) });

export const productIndexableLanguages = (
  slugs: PtProductSlugs,
  translated: readonly Language[],
  ready: Record<Language, boolean> = PRODUCT_LANGUAGE_READY,
): Language[] =>
  SUPPORTED_LANGUAGES.filter(
    (language) =>
      language === SEO_LANGUAGE ||
      (ready[language] && Boolean(slugs[language]) && translated.includes(language)),
  );

export const productLinkLanguage = (
  language: Language,
  slugs: PtProductSlugs,
  translated: readonly Language[],
  ready: Record<Language, boolean> = PRODUCT_LANGUAGE_READY,
): Language =>
  productIndexableLanguages(slugs, translated, ready).includes(language) ? language : SEO_LANGUAGE;

export const isProductNoindex = (
  language: Language,
  slugs: PtProductSlugs,
  translated: readonly Language[] | undefined,
  ready: Record<Language, boolean> = PRODUCT_LANGUAGE_READY,
): boolean =>
  translated !== undefined &&
  !productIndexableLanguages(slugs, translated, ready).includes(language);

export const buildProductAlternates = (
  base: string,
  slugs: PtProductSlugs,
  translated: readonly Language[] | undefined,
  ready: Record<Language, boolean> = PRODUCT_LANGUAGE_READY,
): HreflangLink[] =>
  translated === undefined
    ? []
    : withXDefault(
        productIndexableLanguages(slugs, translated, ready).map((language) => ({
          hreflang: language,
          href: productUrl(base, slugs, language),
        })),
      );

export const minimalProductSeo = (base: string, language: Language, slug: string): ShopSeo => ({
  canonical: shopUrl(base, { language, productSlug: slug }),
  alternates: [],
  title: null,
  description: null,
  jsonLd: null,
  noindex: false,
  image: null,
  ogType: OgType.Product,
  language,
});

export const absoluteUrl = (base: string, url: string): string => {
  try {
    return new URL(url, `${base.replace(/\/+$/, "")}/`).toString();
  } catch {
    return url;
  }
};

export const firstImageUrl = (base: string, images: { url: string }[]): string | null => {
  const first = images[0];
  return first ? absoluteUrl(base, first.url) : null;
};

export const collectionCoverUrl = (
  base: string,
  items: { collectionId: string | null; image: { url: string } | null }[],
  collectionId: string | undefined,
): string | null => {
  const cover = items.find(
    (item) => (!collectionId || item.collectionId === collectionId) && item.image,
  )?.image;
  return cover ? absoluteUrl(base, cover.url) : null;
};

export const catalogJsonLdDocuments = (
  refined: boolean,
  breadcrumb: Record<string, unknown>,
  collectionPage: Record<string, unknown>,
): Record<string, unknown>[] => (refined ? [] : [breadcrumb, collectionPage]);

const fractionDigits = (currency: string): number => {
  try {
    return (
      new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions()
        .maximumFractionDigits ?? DEFAULT_FRACTION_DIGITS
    );
  } catch {
    return DEFAULT_FRACTION_DIGITS;
  }
};

export const formatPrice = (cents: number, currency: string): string => {
  const digits = fractionDigits(currency);
  return (cents / 10 ** digits).toFixed(digits);
};

const OFFER_TERMS = { availability: SCHEMA_IN_STOCK, itemCondition: SCHEMA_NEW_CONDITION };

const aggregateRatingOf = (rating: JsonLdProduct["rating"]): Record<string, unknown> | null => {
  if (!rating) return null;
  const { ratingValue, reviewCount } = rating;
  if (!Number.isInteger(reviewCount) || reviewCount < REVIEW_MIN_COUNT_FOR_AVERAGE) return null;
  if (!Number.isFinite(ratingValue) || ratingValue < 1 || ratingValue > 5) return null;
  return { "@type": "AggregateRating", ratingValue, reviewCount };
};

export const buildProductJsonLd = (input: JsonLdProduct): Record<string, unknown> | null => {
  const prices = input.product.variants.map((variant) => variant.priceCents);
  if (prices.length === 0) return null;
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  const url = input.url ?? productUrl(input.base, input.product.slugs, input.language);
  const offers =
    low === high
      ? {
          "@type": "Offer",
          url,
          price: formatPrice(low, input.currency),
          priceCurrency: input.currency,
          ...OFFER_TERMS,
        }
      : {
          "@type": "AggregateOffer",
          url,
          lowPrice: formatPrice(low, input.currency),
          highPrice: formatPrice(high, input.currency),
          offerCount: prices.length,
          priceCurrency: input.currency,
          ...OFFER_TERMS,
        };
  const images = (input.product.images ?? []).map((image) => absoluteUrl(input.base, image.url));
  const [onlyVariant] = input.product.variants;
  const aggregateRating = aggregateRatingOf(input.rating);
  return {
    "@context": SCHEMA_CONTEXT,
    "@type": "Product",
    name: input.product.name,
    ...(input.product.description ? { description: input.product.description } : {}),
    url,
    ...(images.length > 0 ? { image: images } : {}),
    ...(input.product.variants.length === 1 && onlyVariant?.sku ? { sku: onlyVariant.sku } : {}),
    brand: { "@type": "Brand", name: BRAND_NAME },
    offers,
    ...(aggregateRating ? { aggregateRating } : {}),
  };
};

export type JsonLdOrganization = { name: string; url: string; sameAs: string[] };
export type JsonLdItemList = {
  base: string;
  language?: Language | undefined;
  items: {
    slugs: PtProductSlugs;
    name: string;
    translated?: readonly Language[] | undefined;
    position?: number | undefined;
  }[];
};

export const buildOrganizationJsonLd = (input: JsonLdOrganization): Record<string, unknown> => ({
  "@context": SCHEMA_CONTEXT,
  "@type": "Organization",
  name: input.name,
  url: input.url,
  logo: `${input.url.replace(/\/+$/, "")}${LOGO_PATH}`,
  areaServed: AREA_SERVED,
  contactPoint: {
    "@type": "ContactPoint",
    contactType: CONTACT_TYPE_SUPPORT,
    email: EMAIL_ADDRESS,
  },
  ...(input.sameAs.length > 0 ? { sameAs: input.sameAs } : {}),
});

export type JsonLdCollectionPage = JsonLdItemList & {
  name: string;
  language: Language;
  collectionSlug?: string | undefined;
  page?: number | undefined;
};

export const buildCollectionPageJsonLd = (input: JsonLdCollectionPage): Record<string, unknown> => {
  const list = buildItemListJsonLd(input);
  return {
    "@context": SCHEMA_CONTEXT,
    "@type": "CollectionPage",
    name: input.name,
    url: shopUrl(input.base, {
      language: input.language,
      collectionSlug: input.collectionSlug,
      page: input.page,
    }),
    ...(list
      ? { mainEntity: { "@type": "ItemList", itemListElement: list["itemListElement"] } }
      : {}),
  };
};

export const buildWebSiteJsonLd = (input: {
  name: string;
  url: string;
}): Record<string, unknown> => ({
  "@context": SCHEMA_CONTEXT,
  "@type": "WebSite",
  name: input.name,
  url: input.url,
  potentialAction: {
    "@type": "SearchAction",
    target: {
      "@type": "EntryPoint",
      urlTemplate: `${shopUrl(input.url, {})}?q={${SEARCH_TERM_PLACEHOLDER}}`,
    },
    "query-input": `required name=${SEARCH_TERM_PLACEHOLDER}`,
  },
});

export const pickProductOwner = <T extends { market: { id: string; countryCode: string } }>(
  owners: T[],
  defaultMarketId: string | null,
  country: string | undefined,
): T | undefined =>
  country
    ? owners.find((owner) => owner.market.countryCode === country)
    : owners.find((owner) => owner.market.id === defaultMarketId);

export const buildItemListJsonLd = (input: JsonLdItemList): Record<string, unknown> | null => {
  if (input.items.length === 0) return null;
  return {
    "@context": SCHEMA_CONTEXT,
    "@type": "ItemList",
    itemListElement: input.items.map((item, index) => ({
      "@type": "ListItem",
      position: item.position ?? index + 1,
      name: item.name,
      url: productUrl(
        input.base,
        item.slugs,
        productLinkLanguage(input.language ?? SEO_LANGUAGE, item.slugs, item.translated ?? []),
      ),
    })),
  };
};

export const buildBreadcrumbJsonLd = (input: JsonLdBreadcrumb): Record<string, unknown> => {
  const base = input.base.replace(/\/+$/, "");
  const trail = [
    { name: input.labels.home, url: `${base}/${input.language}` },
    {
      name: input.labels.collections,
      url: shopUrl(base, { language: input.language }),
    },
    ...(input.collection
      ? [
          {
            name: input.collection.name,
            url: shopUrl(base, {
              language: input.language,
              collectionSlug: input.collection.slug,
            }),
          },
        ]
      : []),
    ...(input.product
      ? [
          {
            name: input.product.name,
            url: shopUrl(base, { language: input.language, productSlug: input.product.slug }),
          },
        ]
      : []),
  ];
  return {
    "@context": SCHEMA_CONTEXT,
    "@type": "BreadcrumbList",
    itemListElement: trail.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  };
};

export const serializeJsonLd = (data: unknown): string =>
  JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replaceAll(String.fromCharCode(0x2028), "\\u2028")
    .replaceAll(String.fromCharCode(0x2029), "\\u2029");

const sitemapEntry = (loc: string, links: HreflangLink[]): string =>
  [
    "  <url>",
    `    <loc>${escapeXml(loc)}</loc>`,
    ...links.map(
      (link) =>
        `    <xhtml:link rel="alternate" hreflang="${escapeXml(link.hreflang)}" href="${escapeXml(link.href)}"/>`,
    ),
    "  </url>",
  ].join("\n");

export const buildShopSitemapEntries = (input: ShopSeoInput): string[] => {
  const entries: string[] = [];
  if (input.markets.length === 0) return entries;
  const slugs: (string | undefined)[] = [undefined, ...new Set(input.collectionSlugs)];
  for (const collectionSlug of slugs) {
    const links = buildCatalogAlternates(input.base, collectionSlug);
    for (const language of SUPPORTED_LANGUAGES) {
      entries.push(sitemapEntry(shopUrl(input.base, { language, collectionSlug }), links));
    }
  }
  const products = new Map<string, SitemapProductSlugs>();
  for (const market of input.markets) {
    for (const slugs of input.productsByMarket[market.id] ?? []) {
      if (slugs.sellable === false) continue;
      if (!products.has(slugs.pt)) products.set(slugs.pt, slugs);
    }
  }
  for (const slugs of products.values()) {
    const translated = slugs.translated ?? [];
    const links = buildProductAlternates(input.base, slugs, translated);
    for (const language of productIndexableLanguages(slugs, translated)) {
      entries.push(sitemapEntry(productUrl(input.base, slugs, language), links));
    }
  }
  return entries;
};

const openGraphMeta = (seo: ShopSeo, title: string, description: string): ShopHead["meta"] => {
  const language = seo.language ?? SEO_LANGUAGE;
  return [
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:type", content: seo.ogType ?? OgType.Website },
    { property: "og:url", content: seo.canonical },
    { property: "og:site_name", content: BRAND_NAME },
    { property: "og:locale", content: OG_LOCALE[language] },
    { name: "twitter:card", content: seo.image ? TWITTER_CARD_LARGE : TWITTER_CARD_SMALL },
    ...(seo.image
      ? [
          { property: "og:image", content: seo.image },
          { name: "twitter:image", content: seo.image },
        ]
      : []),
  ];
};

export const buildShopHead = (
  seo: ShopSeo | undefined,
  fallback: { title: string; description: string },
): ShopHead => {
  const title =
    composeSeoTitle(seo?.title, seo?.pageLabel, seo?.titleDescriptor) ??
    clampSeoTitle(fallback.title);
  const description = composeSeoDescription(seo?.description, fallback.description) ?? "";
  const noindex = !seo || seo.noindex;
  return {
    meta: [
      { title },
      { name: "description", content: description },
      ...(noindex ? [{ name: "robots", content: ROBOTS_NOINDEX_FOLLOW }] : []),
      ...(seo ? openGraphMeta(seo, title, description) : []),
    ],
    links: seo
      ? [
          { rel: "canonical", href: seo.canonical },
          ...seo.alternates.map((link) => ({
            rel: "alternate",
            hrefLang: link.hreflang,
            href: link.href,
          })),
        ]
      : [],
    scripts: seo?.jsonLd ? [{ type: JSON_LD_TYPE, children: seo.jsonLd }] : [],
  };
};

const XHTML_NAMESPACE = 'xmlns:xhtml="http://www.w3.org/1999/xhtml"';

export const mergeSitemapEntries = (sitemap: string, entries: string[]): string => {
  if (entries.length === 0) return sitemap;
  const withNamespace = sitemap.includes(XHTML_NAMESPACE)
    ? sitemap
    : sitemap.replace("<urlset ", `<urlset ${XHTML_NAMESPACE} `);
  return withNamespace.replace("</urlset>", `${entries.join("\n")}\n</urlset>`);
};
