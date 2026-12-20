import { describe, expect, it } from "vitest";
import { SUPPORTED_LANGUAGES } from "@/lib/shared/content/types";
import { SEO_DESCRIPTION_MAX, SEO_TITLE_MAX, SEO_TITLE_SUFFIX } from "@/lib/shared/seo-limits";
import { shopTexts } from "@/lib/site/shop/shop-texts";
import {
  ROBOTS_NOINDEX_FOLLOW,
  X_DEFAULT,
  buildCatalogAlternates,
  buildCollectionPageJsonLd,
  buildItemListJsonLd,
  buildShopHead,
  buildShopSitemapEntries,
  catalogPageLinks,
  resolveSeoPage,
  type ShopSeo,
} from "@/lib/site/shop/seo";
import { composeSeoDescription, composeSeoTitle } from "@/lib/site/shop/seo-text";

const BASE = "https://memoriaprint.pt";
const SLUGS = { pt: "praia-azul", en: "blue-beach", es: "playa-azul" };
const LONG_NAME =
  "Uma colecao com um nome muito longo que ultrapassa o limite de sessenta caracteres";
const length = (text: string): number => Array.from(text).length;

const seoOf = (overrides: Partial<ShopSeo>): ShopSeo => ({
  canonical: `${BASE}/pt/colecao`,
  alternates: [],
  title: "Prints",
  description: "Texto",
  jsonLd: null,
  noindex: false,
  image: null,
  ogType: null,
  language: "pt",
  ...overrides,
});

const robotsOf = (head: ReturnType<typeof buildShopHead>): string | undefined =>
  head.meta.find((entry) => entry["name"] === "robots")?.["content"];

describe("resolveSeoPage", () => {
  it("keeps valid pages, clamps over range and ignores the sentinel", () => {
    expect(resolveSeoPage(undefined, false, 3)).toBe(1);
    expect(resolveSeoPage(0, false, 3)).toBe(1);
    expect(resolveSeoPage(2, false, 3)).toBe(2);
    expect(resolveSeoPage(99, false, 3)).toBe(3);
  });

  it("uses page 1 for refined views", () => {
    expect(resolveSeoPage(4, true, 9)).toBe(1);
  });
});

describe("catalogPageLinks", () => {
  it("has a param-free canonical on page 1", () => {
    expect(catalogPageLinks(BASE, "pt", undefined, 1).canonical).toBe(`${BASE}/pt/colecao`);
    expect(catalogPageLinks(BASE, "en", "porto", 1).canonical).toBe(`${BASE}/en/collection/porto`);
  });

  it("self-canonicalizes pages after the first", () => {
    expect(catalogPageLinks(BASE, "pt", undefined, 2).canonical).toBe(`${BASE}/pt/colecao?page=2`);
    expect(catalogPageLinks(BASE, "es", "porto", 3).canonical).toBe(
      `${BASE}/es/coleccion/porto?page=3`,
    );
  });

  it("keeps the same page in every language alternate", () => {
    const { alternates } = catalogPageLinks(BASE, "pt", "porto", 2);
    expect(alternates).toHaveLength(SUPPORTED_LANGUAGES.length + 1);
    expect(alternates.every((link) => link.href.endsWith("?page=2"))).toBe(true);
    expect(alternates.map((link) => link.hreflang)).toEqual([...SUPPORTED_LANGUAGES, X_DEFAULT]);
    expect(alternates[1]?.href).toBe(`${BASE}/en/collection/porto?page=2`);
  });

  it("has no page in alternates on page 1", () => {
    const { alternates } = catalogPageLinks(BASE, "pt", undefined, 1);
    expect(alternates.some((link) => link.href.includes("page="))).toBe(false);
    expect(alternates).toEqual(buildCatalogAlternates(BASE, undefined));
  });
});

describe("robots and canonical in the head", () => {
  const fallback = { title: "T", description: "D" };

  it("indexes pages 2+ with their own canonical", () => {
    const canonical = `${BASE}/pt/colecao?page=2`;
    const head = buildShopHead(seoOf({ canonical, pageLabel: "página 2" }), fallback);
    expect(robotsOf(head)).toBeUndefined();
    expect(head.links).toContainEqual({ rel: "canonical", href: canonical });
  });

  it("marks refined views noindex,follow with the page 1 canonical", () => {
    const head = buildShopHead(seoOf({ noindex: true }), fallback);
    expect(robotsOf(head)).toBe(ROBOTS_NOINDEX_FOLLOW);
    expect(head.links).toContainEqual({ rel: "canonical", href: `${BASE}/pt/colecao` });
  });

  it("puts the page label in the head title", () => {
    const head = buildShopHead(seoOf({ title: "Porto", pageLabel: "página 2" }), fallback);
    expect(head.meta[0]).toEqual({ title: `Porto, página 2${SEO_TITLE_SUFFIX}` });
  });
});

describe("paged titles and descriptions", () => {
  it.each(SUPPORTED_LANGUAGES)("keeps the label and suffix within the limit in %s", (language) => {
    const label = shopTexts[language].catalog.pageLabel(12);
    const title = composeSeoTitle(LONG_NAME, label) ?? "";
    expect(length(title)).toBeLessThanOrEqual(SEO_TITLE_MAX);
    expect(title.endsWith(`, ${label}${SEO_TITLE_SUFFIX}`)).toBe(true);
    const description = composeSeoDescription("palavra ".repeat(60), null, label) ?? "";
    expect(length(description)).toBeLessThanOrEqual(SEO_DESCRIPTION_MAX);
    expect(description.endsWith(` (${label})`)).toBe(true);
  });

  it("uses the three language labels", () => {
    expect(composeSeoTitle("Porto", shopTexts.pt.catalog.pageLabel(2))).toBe(
      "Porto, página 2 | Memoria Print",
    );
    expect(composeSeoTitle("Porto", shopTexts.en.catalog.pageLabel(2))).toBe(
      "Porto, page 2 | Memoria Print",
    );
    expect(composeSeoTitle("Porto", shopTexts.es.catalog.pageLabel(2))).toBe(
      "Porto, página 2 | Memoria Print",
    );
  });

  it("leaves page 1 unchanged", () => {
    expect(composeSeoTitle("Porto")).toBe("Porto | Memoria Print");
    expect(composeSeoDescription("Texto")).toBe("Texto");
  });

  it("falls back to the given description with the label", () => {
    expect(composeSeoDescription("", "Prints autorais", "page 2")).toBe("Prints autorais (page 2)");
    expect(composeSeoDescription("", "", "page 2")).toBeNull();
  });
});

describe("paged JSON-LD", () => {
  const items = [
    { slugs: SLUGS, name: "A", position: 37 },
    { slugs: SLUGS, name: "B", position: 38 },
  ];

  it("keeps global positions across pages", () => {
    const list = buildItemListJsonLd({ base: BASE, items });
    const positions = (list?.["itemListElement"] as { position: number }[]).map(
      (item) => item.position,
    );
    expect(positions).toEqual([37, 38]);
  });

  it("defaults to a local position when none is given", () => {
    const list = buildItemListJsonLd({ base: BASE, items: [{ slugs: SLUGS, name: "A" }] });
    expect(JSON.stringify(list)).toContain('"position":1');
  });

  it("matches the CollectionPage url to the canonical", () => {
    const page = buildCollectionPageJsonLd({
      base: BASE,
      language: "en",
      collectionSlug: "porto",
      name: "Porto",
      items,
      page: 2,
    });
    expect(page["url"]).toBe(catalogPageLinks(BASE, "en", "porto", 2).canonical);
    const first = buildCollectionPageJsonLd({ base: BASE, language: "pt", name: "Prints", items });
    expect(first["url"]).toBe(`${BASE}/pt/colecao`);
  });
});

describe("sitemap", () => {
  it("never lists page urls", () => {
    const entries = buildShopSitemapEntries({
      base: BASE,
      markets: [
        {
          id: "m",
          countryCode: "PT",
          name: "PT",
          currency: "EUR",
          defaultLocale: "pt-PT",
          locales: ["pt-PT"],
          urlPrefix: null,
        },
      ],
      productsByMarket: {},
      collectionSlugs: ["porto"],
    });
    expect(entries.length).toBeGreaterThan(0);
    expect(entries.join("\n")).not.toContain("page=");
  });
});
