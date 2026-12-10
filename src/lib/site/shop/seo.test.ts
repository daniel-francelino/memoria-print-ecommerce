import { describe, expect, it } from "vitest";
import type { PublicMarket } from "@/lib/site/shop/catalog-types";
import {
  JSON_LD_TYPE,
  ROBOTS_NOINDEX_FOLLOW,
  TRANSLATED_PRODUCT_CONTENT_READY,
  X_DEFAULT,
  isProductNoindex,
  minimalProductSeo,
  buildBreadcrumbJsonLd,
  buildHreflangLinks,
  buildItemListJsonLd,
  buildProductAlternates,
  buildProductJsonLd,
  buildShopHead,
  buildShopSitemapEntries,
  mergeSitemapEntries,
  productSlugOf,
  productUrl,
  resolveBaseUrl,
  serializeJsonLd,
  shopUrl,
} from "@/lib/site/shop/seo";

const BASE = "https://memoriaprint.pt";
const PT_ID = "11111111-1111-4111-8111-111111111111";
const BR_ID = "22222222-2222-4222-8222-222222222222";
const SLUGS = { pt: "praia-azul", en: "blue-beach", es: "playa-azul" };
const PARTIAL = { pt: "praia-azul", en: "blue-beach" };

const market = (overrides: Partial<PublicMarket>): PublicMarket => ({
  id: PT_ID,
  countryCode: "PT",
  name: "Portugal",
  currency: "EUR",
  defaultLocale: "pt-PT",
  locales: ["pt-PT", "en"],
  urlPrefix: null,
  ...overrides,
});

const pt = market({});
const br = market({
  id: BR_ID,
  countryCode: "BR",
  currency: "BRL",
  defaultLocale: "pt-BR",
  locales: ["pt-BR"],
});

describe("resolveBaseUrl", () => {
  it("uses the configured https origin and strips the path", () => {
    expect(resolveBaseUrl("https://a.example/x/", true, BASE)).toBe("https://a.example");
  });

  it("allows http only outside production", () => {
    expect(resolveBaseUrl("http://localhost:3000", false, BASE)).toBe("http://localhost:3000");
    expect(resolveBaseUrl("http://localhost:3000", true, BASE)).toBe(BASE);
  });

  it("falls back to the constant when missing or invalid", () => {
    expect(resolveBaseUrl(undefined, true, BASE)).toBe(BASE);
    expect(resolveBaseUrl("not a url", false, BASE)).toBe(BASE);
    expect(resolveBaseUrl("javascript:alert(1)", false, BASE)).toBe(BASE);
  });
});

describe("shopUrl", () => {
  it("builds canonical urls", () => {
    expect(shopUrl(`${BASE}/`, {})).toBe(`${BASE}/pt/colecao`);
    expect(shopUrl(BASE, { country: "PT" })).toBe(`${BASE}/pt/colecao?country=PT`);
    expect(shopUrl(BASE, { country: "PT", page: 2 })).toBe(`${BASE}/pt/colecao?country=PT&page=2`);
    expect(shopUrl(BASE, { country: "PT", page: 1 })).toBe(`${BASE}/pt/colecao?country=PT`);
    expect(shopUrl(BASE, { productSlug: "praia-azul" })).toBe(`${BASE}/pt/print/praia-azul`);
    expect(shopUrl(BASE, { language: "en", productSlug: "blue-beach" })).toBe(
      `${BASE}/en/print/blue-beach`,
    );
  });
});

describe("buildHreflangLinks", () => {
  it("emits language-region pairs per enabled market plus x-default to /pt/colecao", () => {
    const links = buildHreflangLinks(BASE, [pt, br]);
    expect(links.map((link) => link.hreflang)).toEqual(["pt-PT", "en-PT", "pt-BR", X_DEFAULT]);
    expect(links[0]?.href).toBe(`${BASE}/pt/colecao?country=PT`);
    expect(links[2]?.href).toBe(`${BASE}/pt/colecao?country=BR`);
    expect(links[3]?.href).toBe(`${BASE}/pt/colecao`);
  });

  it("returns nothing without markets and ignores invalid locales", () => {
    expect(buildHreflangLinks(BASE, [])).toEqual([]);
    expect(buildHreflangLinks(BASE, [market({ locales: ["1"] })])).toEqual([]);
  });
});

describe("product slugs", () => {
  it("falls back to the pt slug when a locale has none", () => {
    expect(productSlugOf(PARTIAL, "en")).toBe("blue-beach");
    expect(productSlugOf(PARTIAL, "es")).toBe("praia-azul");
    expect(productUrl(BASE, PARTIAL, "es")).toBe(`${BASE}/es/print/praia-azul`);
  });

  it("lists each locale with its own slug and x-default to pt when content is translated", () => {
    expect(buildProductAlternates(BASE, SLUGS, true)).toEqual([
      { hreflang: "pt", href: `${BASE}/pt/print/praia-azul` },
      { hreflang: "en", href: `${BASE}/en/print/blue-beach` },
      { hreflang: "es", href: `${BASE}/es/print/playa-azul` },
      { hreflang: X_DEFAULT, href: `${BASE}/pt/print/praia-azul` },
    ]);
  });

  it("omits locales without their own slug when translated", () => {
    const links = buildProductAlternates(BASE, PARTIAL, true);
    expect(links.map((link) => link.hreflang)).toEqual(["pt", "en", X_DEFAULT]);
  });

  it("lists only pt and x-default while translated content is not ready", () => {
    expect(buildProductAlternates(BASE, SLUGS, false)).toEqual([
      { hreflang: "pt", href: `${BASE}/pt/print/praia-azul` },
      { hreflang: X_DEFAULT, href: `${BASE}/pt/print/praia-azul` },
    ]);
  });

  it("ships with translated content marked as not ready", () => {
    expect(TRANSLATED_PRODUCT_CONTENT_READY).toBe(false);
    expect(buildProductAlternates(BASE, SLUGS)).toEqual(buildProductAlternates(BASE, SLUGS, false));
  });

  it("marks en and es noindex only while translated content is not ready", () => {
    expect(isProductNoindex("pt", false)).toBe(false);
    expect(isProductNoindex("en", false)).toBe(true);
    expect(isProductNoindex("es", false)).toBe(true);
    expect(isProductNoindex("en", true)).toBe(false);
  });

  it("builds a minimal self-canonical seo for a fallback page", () => {
    expect(minimalProductSeo(BASE, "pt", "praia-azul", false)).toMatchObject({
      canonical: `${BASE}/pt/print/praia-azul`,
      noindex: false,
      jsonLd: null,
    });
    expect(minimalProductSeo(BASE, "en", "praia-azul", false)).toMatchObject({
      canonical: `${BASE}/en/print/praia-azul`,
      noindex: true,
    });
    expect(minimalProductSeo(BASE, "en", "praia-azul", true).noindex).toBe(false);
  });
});

describe("buildItemListJsonLd", () => {
  it("uses the locale slug when translated and skips empty lists", () => {
    const data = buildItemListJsonLd({
      base: BASE,
      language: "en",
      translated: true,
      items: [{ slugs: PARTIAL, name: "Print" }],
    });
    expect(data?.["itemListElement"]).toEqual([
      { "@type": "ListItem", position: 1, name: "Print", url: `${BASE}/en/print/blue-beach` },
    ]);
    expect(buildItemListJsonLd({ base: BASE, items: [] })).toBeNull();
  });

  it("uses pt urls for other languages while translated content is not ready", () => {
    const data = buildItemListJsonLd({
      base: BASE,
      language: "en",
      translated: false,
      items: [{ slugs: PARTIAL, name: "Print" }],
    });
    expect(JSON.stringify(data)).toContain(`${BASE}/pt/print/praia-azul`);
    expect(JSON.stringify(data)).not.toContain("/en/");
  });

  it("defaults to the pt slug", () => {
    const data = buildItemListJsonLd({ base: BASE, items: [{ slugs: SLUGS, name: "Print" }] });
    expect(JSON.stringify(data)).toContain(`${BASE}/pt/print/praia-azul`);
  });
});

describe("buildProductJsonLd", () => {
  const product = {
    name: "Print",
    slugs: PARTIAL,
    description: "Desc",
    variants: [
      { priceCents: 1990, sku: "A" },
      { priceCents: 1990, sku: "B" },
    ],
  };

  it("builds an Offer from server values without availability", () => {
    const data = buildProductJsonLd({ base: BASE, language: "pt", currency: "EUR", product });
    expect(data).toMatchObject({
      "@type": "Product",
      name: "Print",
      description: "Desc",
      url: `${BASE}/pt/print/praia-azul`,
      offers: { "@type": "Offer", price: "19.90", priceCurrency: "EUR" },
    });
    expect(JSON.stringify(data)).not.toContain("availability");
  });

  it("uses the requested locale slug for the url when translated", () => {
    const base = { base: BASE, currency: "EUR", product, translated: true };
    const en = buildProductJsonLd({ ...base, language: "en" });
    expect(en?.["url"]).toBe(`${BASE}/en/print/blue-beach`);
    const es = buildProductJsonLd({ ...base, language: "es" });
    expect(es?.["url"]).toBe(`${BASE}/es/print/praia-azul`);
  });

  it("uses the pt url for other languages while translated content is not ready", () => {
    const en = buildProductJsonLd({
      base: BASE,
      language: "en",
      currency: "EUR",
      product,
      translated: false,
    });
    expect(en?.["url"]).toBe(`${BASE}/pt/print/praia-azul`);
  });

  it("builds an AggregateOffer for several prices and respects zero-decimal currencies", () => {
    const multi = {
      ...product,
      variants: [
        { priceCents: 1000, sku: "A" },
        { priceCents: 2500, sku: "B" },
      ],
    };
    const data = buildProductJsonLd({
      base: BASE,
      language: "pt",
      currency: "JPY",
      product: multi,
    });
    expect(data?.["offers"]).toMatchObject({
      "@type": "AggregateOffer",
      lowPrice: "1000",
      highPrice: "2500",
      offerCount: 2,
    });
  });

  it("returns null without variants", () => {
    expect(
      buildProductJsonLd({
        base: BASE,
        language: "pt",
        currency: "EUR",
        product: { ...product, variants: [] },
      }),
    ).toBeNull();
  });
});

describe("buildBreadcrumbJsonLd", () => {
  const labels = { home: "Início", collections: "Coleções" };

  it("builds home > collections for the index", () => {
    const data = buildBreadcrumbJsonLd({ base: `${BASE}/`, language: "pt", labels });
    expect(data["@type"]).toBe("BreadcrumbList");
    expect(data["itemListElement"]).toEqual([
      { "@type": "ListItem", position: 1, name: "Início", item: `${BASE}/pt` },
      { "@type": "ListItem", position: 2, name: "Coleções", item: `${BASE}/pt/colecao` },
    ]);
  });

  it("appends the collection with its translated path", () => {
    const data = buildBreadcrumbJsonLd({
      base: BASE,
      language: "en",
      labels,
      collection: { name: "Praia", slug: "praia" },
    });
    expect(data["itemListElement"]).toHaveLength(3);
    expect(data["itemListElement"]).toContainEqual({
      "@type": "ListItem",
      position: 3,
      name: "Praia",
      item: `${BASE}/en/collection/praia`,
    });
  });
});

describe("serializeJsonLd", () => {
  it("escapes script-closing sequences", () => {
    const text = serializeJsonLd({ name: "</script><script>alert(1)</script> &  " });
    expect(text).not.toContain("</script>");
    expect(text).not.toContain("<");
    expect(text).not.toContain(" ");
    expect(JSON.parse(text).name).toBe("</script><script>alert(1)</script> &  ");
  });
});

describe("buildShopHead", () => {
  const fallback = { title: "T", description: "D" };

  it("is noindex without data and has no structured data", () => {
    const head = buildShopHead(undefined, fallback);
    expect(head.meta[0]).toEqual({ title: "T" });
    expect(head.meta).toContainEqual({ name: "robots", content: ROBOTS_NOINDEX_FOLLOW });
    expect(head.links).toEqual([]);
    expect(head.scripts).toEqual([]);
  });

  it("adds canonical, alternates and json-ld when indexable", () => {
    const head = buildShopHead(
      {
        canonical: `${BASE}/shop/x`,
        alternates: [{ hreflang: "pt-PT", href: `${BASE}/shop/x?country=PT` }],
        title: "Praia",
        description: "Texto",
        jsonLd: "{}",
        noindex: false,
      },
      fallback,
    );
    expect(head.meta[0]).toEqual({ title: "Praia | Memoria Print" });
    expect(head.meta.some((item) => item["name"] === "robots")).toBe(false);
    expect(head.links[0]).toEqual({ rel: "canonical", href: `${BASE}/shop/x` });
    expect(head.links[1]).toMatchObject({ rel: "alternate", hrefLang: "pt-PT" });
    expect(head.scripts).toEqual([{ type: JSON_LD_TYPE, children: "{}" }]);
  });

  it("keeps the product canonical but marks noindex when flagged", () => {
    const head = buildShopHead(
      {
        canonical: `${BASE}/pt/print/praia-azul`,
        alternates: [],
        title: null,
        description: null,
        jsonLd: null,
        noindex: true,
      },
      fallback,
    );
    expect(head.links).toEqual([{ rel: "canonical", href: `${BASE}/pt/print/praia-azul` }]);
    expect(head.meta).toContainEqual({ name: "robots", content: ROBOTS_NOINDEX_FOLLOW });
  });
});

describe("sitemap", () => {
  const input = {
    base: BASE,
    markets: [pt],
    productsByMarket: {
      [PT_ID]: [PARTIAL, { pt: "esgotado", sellable: false }, { pt: "vendavel", sellable: true }],
      [BR_ID]: [{ pt: "outro-print" }],
    },
    collectionSlugs: ["praia", "praia"],
  };
  const entries = buildShopSitemapEntries({ ...input, translated: true });

  it("emits only pt product urls while translated content is not ready", () => {
    const text = buildShopSitemapEntries({ ...input, translated: false }).join("\n");
    expect(text).toContain(`<loc>${BASE}/pt/print/praia-azul</loc>`);
    expect(text).not.toContain("/en/print/");
    expect(text).not.toContain("/es/print/");
    expect(text).not.toContain(`hreflang="en" href="${BASE}/en/print/`);
    expect(text).toContain(`hreflang="x-default" href="${BASE}/pt/print/praia-azul"`);
    expect(buildShopSitemapEntries(input).join("\n")).toBe(text);
  });

  it("skips products flagged as not sellable and keeps those without the flag", () => {
    const text = entries.join("\n");
    expect(text).not.toContain("esgotado");
    expect(text).toContain("/pt/print/vendavel");
    expect(text).toContain("/pt/print/praia-azul");
  });

  it("lists catalog, collections per language and products of enabled markets only", () => {
    const text = entries.join("\n");
    expect(text).not.toContain("/colecao?country");
    expect(text).toContain(`<loc>${BASE}/pt/colecao</loc>`);
    expect(text).toContain(`<loc>${BASE}/en/collection</loc>`);
    expect(text).toContain(`<loc>${BASE}/es/coleccion/praia</loc>`);
    expect(text).toContain(`hreflang="en" href="${BASE}/en/collection/praia"`);
    expect(text.split(`<loc>${BASE}/pt/colecao/praia</loc>`)).toHaveLength(2);
    expect(text).toContain(`<loc>${BASE}/pt/print/praia-azul</loc>`);
    expect(text).toContain(`<loc>${BASE}/en/print/blue-beach</loc>`);
    expect(text).not.toContain(`/es/print/`);
    expect(text).toContain(`hreflang="en" href="${BASE}/en/print/blue-beach"`);
    expect(text).toContain(`hreflang="x-default" href="${BASE}/pt/print/praia-azul"`);
    expect(text).not.toContain("country=");
    expect(text).not.toContain("outro-print");
  });

  it("merges entries keeping the original document and adding the xhtml namespace", () => {
    const original = '<?xml version="1.0"?>\n<urlset xmlns="x">\n</urlset>\n';
    const merged = mergeSitemapEntries(original, entries);
    expect(merged).toContain('xmlns:xhtml="http://www.w3.org/1999/xhtml"');
    expect(merged.endsWith("</urlset>\n")).toBe(true);
    expect(mergeSitemapEntries(original, [])).toBe(original);
  });
});
