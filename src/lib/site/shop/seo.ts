import { escapeXml } from "@/lib/shared/content/sitemap";
import { SUPPORTED_LANGUAGES, type Language } from "@/lib/shared/content/types";
import { collectionIndexPath, collectionPath, productPath } from "@/lib/site/shop/shop-paths";
import type {
  PtProductSlugs,
  PublicMarket,
  SitemapProductSlugs,
} from "@/lib/site/shop/catalog-types";

const SEO_LANGUAGE = "pt";
export const X_DEFAULT = "x-default";
export const BRAND_NAME = "Memoria Print";
export const JSON_LD_TYPE = "application/ld+json";
export const ROBOTS_NOINDEX_FOLLOW = "noindex,follow";
export const TRANSLATED_PRODUCT_CONTENT_READY = false;
const LANGUAGE_PATTERN = /^[A-Za-z]{2,3}/;
const SCHEMA_CONTEXT = "https://schema.org";
const DEFAULT_FRACTION_DIGITS = 2;

export type HreflangLink = { hreflang: string; href: string };
export type ShopSeo = {
  canonical: string;
  alternates: HreflangLink[];
  title: string | null;
  description: string | null;
  jsonLd: string | null;
  noindex: boolean;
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
  translated?: boolean | undefined;
};
export type BreadcrumbLabels = { home: string; collections: string };
export type JsonLdBreadcrumb = {
  base: string;
  language: Language;
  labels: BreadcrumbLabels;
  collection?: { name: string; slug: string } | undefined;
};
export type JsonLdProduct = {
  base: string;
  language: Language;
  currency: string;
  translated?: boolean | undefined;
  product: {
    name: string;
    slugs: PtProductSlugs;
    description: string | null;
    variants: { priceCents: number; sku: string }[];
  };
};

const originOf = (candidate: string | undefined, allowHttp: boolean): string | null => {
  if (!candidate) return null;
  try {
    const url = new URL(candidate);
    if (url.protocol === "https:" || (allowHttp && url.protocol === "http:")) return url.origin;
    return null;
  } catch {
    return null;
  }
};

export const resolveBaseUrl = (
  configured: string | undefined,
  isProd: boolean,
  fallback: string,
): string =>
  originOf(configured, !isProd) ?? originOf(fallback, true) ?? fallback.replace(/\/+$/, "");

export const shopUrl = (
  base: string,
  options: {
    productSlug?: string | undefined;
    country?: string | null | undefined;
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
  if (options.country) params.set("country", options.country);
  if (options.page && options.page > 1) params.set("page", String(options.page));
  const query = params.size > 0 ? `?${params.toString()}` : "";
  return `${base.replace(/\/+$/, "")}${path}${query}`;
};

export const buildCatalogAlternates = (
  base: string,
  collectionSlug: string | undefined,
): HreflangLink[] => [
  ...SUPPORTED_LANGUAGES.map((language) => ({
    hreflang: language,
    href: shopUrl(base, { language, collectionSlug }),
  })),
  { hreflang: X_DEFAULT, href: shopUrl(base, { collectionSlug }) },
];

export const productSlugOf = (slugs: PtProductSlugs, language: Language): string =>
  slugs[language] ?? slugs.pt;

export const productUrl = (base: string, slugs: PtProductSlugs, language: Language): string =>
  shopUrl(base, { language, productSlug: productSlugOf(slugs, language) });

export const productSeoLanguage = (language: Language, translated: boolean): Language =>
  translated ? language : SEO_LANGUAGE;

export const productIndexableLanguages = (slugs: PtProductSlugs, translated: boolean): Language[] =>
  SUPPORTED_LANGUAGES.filter(
    (language) => language === SEO_LANGUAGE || (translated && Boolean(slugs[language])),
  );

export const isProductNoindex = (
  language: Language,
  translated: boolean = TRANSLATED_PRODUCT_CONTENT_READY,
): boolean => !translated && language !== SEO_LANGUAGE;

export const buildProductAlternates = (
  base: string,
  slugs: PtProductSlugs,
  translated: boolean = TRANSLATED_PRODUCT_CONTENT_READY,
): HreflangLink[] => [
  ...productIndexableLanguages(slugs, translated).map((language) => ({
    hreflang: language,
    href: productUrl(base, slugs, language),
  })),
  { hreflang: X_DEFAULT, href: productUrl(base, slugs, SEO_LANGUAGE) },
];

export const minimalProductSeo = (
  base: string,
  language: Language,
  slug: string,
  translated: boolean = TRANSLATED_PRODUCT_CONTENT_READY,
): ShopSeo => ({
  canonical: shopUrl(base, { language, productSlug: slug }),
  alternates: [],
  title: null,
  description: null,
  jsonLd: null,
  noindex: isProductNoindex(language, translated),
});

export const marketHreflangs = (market: PublicMarket): string[] => {
  const locales = market.locales.length > 0 ? market.locales : [market.defaultLocale];
  const languages = locales.flatMap((locale) => {
    const language = locale ? LANGUAGE_PATTERN.exec(locale)?.[0] : undefined;
    return language ? [language.toLowerCase()] : [];
  });
  return [...new Set(languages)].map((language) => `${language}-${market.countryCode}`);
};

export const buildHreflangLinks = (base: string, markets: PublicMarket[]): HreflangLink[] => {
  const seen = new Set<string>();
  const links: HreflangLink[] = [];
  for (const market of markets) {
    const href = shopUrl(base, { country: market.countryCode });
    for (const hreflang of marketHreflangs(market)) {
      if (seen.has(hreflang)) continue;
      seen.add(hreflang);
      links.push({ hreflang, href });
    }
  }
  if (links.length > 0) links.push({ hreflang: X_DEFAULT, href: shopUrl(base, {}) });
  return links;
};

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

export const buildProductJsonLd = (input: JsonLdProduct): Record<string, unknown> | null => {
  const prices = input.product.variants.map((variant) => variant.priceCents);
  if (prices.length === 0) return null;
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  const url = productUrl(
    input.base,
    input.product.slugs,
    productSeoLanguage(input.language, input.translated ?? TRANSLATED_PRODUCT_CONTENT_READY),
  );
  const offers =
    low === high
      ? {
          "@type": "Offer",
          url,
          price: formatPrice(low, input.currency),
          priceCurrency: input.currency,
        }
      : {
          "@type": "AggregateOffer",
          url,
          lowPrice: formatPrice(low, input.currency),
          highPrice: formatPrice(high, input.currency),
          offerCount: prices.length,
          priceCurrency: input.currency,
        };
  return {
    "@context": SCHEMA_CONTEXT,
    "@type": "Product",
    name: input.product.name,
    ...(input.product.description ? { description: input.product.description } : {}),
    url,
    offers,
  };
};

export type JsonLdOrganization = { name: string; url: string; sameAs: string[] };
export type JsonLdItemList = {
  base: string;
  language?: Language | undefined;
  translated?: boolean | undefined;
  items: { slugs: PtProductSlugs; name: string }[];
};

export const buildOrganizationJsonLd = (input: JsonLdOrganization): Record<string, unknown> => ({
  "@context": SCHEMA_CONTEXT,
  "@type": "Organization",
  name: input.name,
  url: input.url,
  ...(input.sameAs.length > 0 ? { sameAs: input.sameAs } : {}),
});

export const buildWebSiteJsonLd = (input: {
  name: string;
  url: string;
}): Record<string, unknown> => ({
  "@context": SCHEMA_CONTEXT,
  "@type": "WebSite",
  name: input.name,
  url: input.url,
});

export const buildItemListJsonLd = (input: JsonLdItemList): Record<string, unknown> | null => {
  if (input.items.length === 0) return null;
  return {
    "@context": SCHEMA_CONTEXT,
    "@type": "ItemList",
    itemListElement: input.items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      url: productUrl(
        input.base,
        item.slugs,
        productSeoLanguage(
          input.language ?? SEO_LANGUAGE,
          input.translated ?? TRANSLATED_PRODUCT_CONTENT_READY,
        ),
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
  const translated = input.translated ?? TRANSLATED_PRODUCT_CONTENT_READY;
  const products = new Map<string, PtProductSlugs>();
  for (const market of input.markets) {
    for (const slugs of input.productsByMarket[market.id] ?? []) {
      if (slugs.sellable === false) continue;
      if (!products.has(slugs.pt)) products.set(slugs.pt, slugs);
    }
  }
  for (const slugs of products.values()) {
    const links = buildProductAlternates(input.base, slugs, translated);
    for (const language of productIndexableLanguages(slugs, translated)) {
      entries.push(sitemapEntry(productUrl(input.base, slugs, language), links));
    }
  }
  return entries;
};

export const buildShopHead = (
  seo: ShopSeo | undefined,
  fallback: { title: string; description: string },
): ShopHead => {
  const title = seo?.title ? `${seo.title} | ${BRAND_NAME}` : fallback.title;
  const description = seo?.description || fallback.description;
  const noindex = !seo || seo.noindex;
  return {
    meta: [
      { title },
      { name: "description", content: description },
      ...(noindex ? [{ name: "robots", content: ROBOTS_NOINDEX_FOLLOW }] : []),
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
