import { describe, expect, it } from "vitest";
import { EMAIL_ADDRESS } from "@/lib/shared/contact";
import type { Language } from "@/lib/shared/content/types";
import type { PublicMarket } from "@/lib/site/shop/catalog-types";
import {
  JSON_LD_TYPE,
  LOGO_PATH,
  ROBOTS_NOINDEX_FOLLOW,
  PRODUCT_LANGUAGE_READY,
  X_DEFAULT,
  absoluteUrl,
  buildBreadcrumbJsonLd,
  buildCatalogAlternates,
  buildCollectionPageJsonLd,
  buildItemListJsonLd,
  buildOrganizationJsonLd,
  buildProductAlternates,
  buildProductJsonLd,
  buildShopHead,
  buildWebSiteJsonLd,
  buildShopSitemapEntries,
  catalogJsonLdDocuments,
  collectionCoverUrl,
  firstImageUrl,
  isProductNoindex,
  mergeSitemapEntries,
  minimalProductSeo,
  pickProductOwner,
  productIndexableLanguages,
  productLinkLanguage,
  productSlugOf,
  productUrl,
  serializeJsonLd,
  shopUrl,
  type ShopSeo,
} from "@/lib/site/shop/seo";

const OG_META = ["og:title", "og:description", "og:type", "og:url", "og:site_name", "og:locale"];
const BASE = "https://memoriaprint.pt";
const PT_ID = "11111111-1111-4111-8111-111111111111";
const BR_ID = "22222222-2222-4222-8222-222222222222";
const SLUGS = { pt: "praia-azul", en: "blue-beach", es: "playa-azul" };
const PARTIAL = { pt: "praia-azul", en: "blue-beach" };
const ALL: Language[] = ["pt", "en", "es"];
const READY_PT_ONLY = { pt: true, en: false, es: false };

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

describe("catalog alternates", () => {
  it("lists pt, en, es reciprocally with x-default on en", () => {
    expect(buildCatalogAlternates(BASE, undefined)).toEqual([
      { hreflang: "pt", href: `${BASE}/pt/colecao` },
      { hreflang: "en", href: `${BASE}/en/collection` },
      { hreflang: "es", href: `${BASE}/es/coleccion` },
      { hreflang: X_DEFAULT, href: `${BASE}/en/collection` },
    ]);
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

describe("product slugs", () => {
  it("falls back to the pt slug when a locale has none", () => {
    expect(productSlugOf(PARTIAL, "en")).toBe("blue-beach");
    expect(productSlugOf(PARTIAL, "es")).toBe("praia-azul");
    expect(productUrl(BASE, PARTIAL, "es")).toBe(`${BASE}/es/print/praia-azul`);
  });

  it("lists each locale with its own slug and x-default to en when content is translated", () => {
    expect(buildProductAlternates(BASE, SLUGS, ALL)).toEqual([
      { hreflang: "pt", href: `${BASE}/pt/print/praia-azul` },
      { hreflang: "en", href: `${BASE}/en/print/blue-beach` },
      { hreflang: "es", href: `${BASE}/es/print/playa-azul` },
      { hreflang: X_DEFAULT, href: `${BASE}/en/print/blue-beach` },
    ]);
  });

  it("omits locales without their own slug", () => {
    const links = buildProductAlternates(BASE, PARTIAL, ALL);
    expect(links.map((link) => link.hreflang)).toEqual(["pt", "en", X_DEFAULT]);
  });

  it("omits locales without translated content even when the slug exists", () => {
    const links = buildProductAlternates(BASE, SLUGS, ["en"]);
    expect(links.map((link) => link.hreflang)).toEqual(["pt", "en", X_DEFAULT]);
    expect(productIndexableLanguages(SLUGS, [])).toEqual(["pt"]);
  });

  it("keeps x-default on pt when en is not emitted", () => {
    expect(buildProductAlternates(BASE, SLUGS, [])).toEqual([
      { hreflang: "pt", href: `${BASE}/pt/print/praia-azul` },
      { hreflang: X_DEFAULT, href: `${BASE}/pt/print/praia-azul` },
    ]);
    expect(buildProductAlternates(BASE, SLUGS, ALL, READY_PT_ONLY)).toEqual(
      buildProductAlternates(BASE, SLUGS, []),
    );
  });

  it("falls back to pt for x-default when en is not indexable", () => {
    const links = buildProductAlternates(BASE, { pt: "praia-azul", es: "playa-azul" }, ALL);
    expect(links.find((link) => link.hreflang === X_DEFAULT)?.href).toBe(
      `${BASE}/pt/print/praia-azul`,
    );
  });

  it("ships with en and es ready", () => {
    expect(PRODUCT_LANGUAGE_READY).toEqual({ pt: true, en: true, es: true });
  });

  it("marks a language noindex per product when slug or translation is missing", () => {
    expect(isProductNoindex("pt", SLUGS, [])).toBe(false);
    expect(isProductNoindex("en", SLUGS, ALL)).toBe(false);
    expect(isProductNoindex("es", SLUGS, ALL)).toBe(false);
    expect(isProductNoindex("es", PARTIAL, ALL)).toBe(true);
    expect(isProductNoindex("en", SLUGS, ["es"])).toBe(true);
    expect(isProductNoindex("es", SLUGS, ["es"])).toBe(false);
    expect(isProductNoindex("en", SLUGS, ALL, READY_PT_ONLY)).toBe(true);
  });

  it("treats unknown translation state differently from none", () => {
    expect(isProductNoindex("en", SLUGS, undefined)).toBe(false);
    expect(isProductNoindex("es", SLUGS, undefined)).toBe(false);
    expect(isProductNoindex("en", SLUGS, [])).toBe(true);
    expect(buildProductAlternates(BASE, SLUGS, undefined)).toEqual([]);
    expect(buildProductAlternates(BASE, SLUGS, []).map((link) => link.hreflang)).toEqual([
      "pt",
      X_DEFAULT,
    ]);
  });

  it("links to pt when a language is not indexable for the product", () => {
    expect(productLinkLanguage("en", SLUGS, ALL)).toBe("en");
    expect(productLinkLanguage("es", PARTIAL, ALL)).toBe("pt");
    expect(productLinkLanguage("en", SLUGS, [])).toBe("pt");
  });

  it("builds a minimal self-canonical seo for a fallback page", () => {
    expect(minimalProductSeo(BASE, "pt", "praia-azul")).toMatchObject({
      canonical: `${BASE}/pt/print/praia-azul`,
      noindex: false,
      jsonLd: null,
    });
    expect(minimalProductSeo(BASE, "en", "praia-azul")).toMatchObject({
      canonical: `${BASE}/en/print/praia-azul`,
      noindex: false,
      alternates: [],
      image: null,
      ogType: "product",
      language: "en",
    });
  });
});

describe("buildItemListJsonLd", () => {
  it("uses the locale slug when translated and skips empty lists", () => {
    const data = buildItemListJsonLd({
      base: BASE,
      language: "en",
      items: [{ slugs: PARTIAL, name: "Print", translated: ALL }],
    });
    expect(data?.["itemListElement"]).toEqual([
      { "@type": "ListItem", position: 1, name: "Print", url: `${BASE}/en/print/blue-beach` },
    ]);
    expect(buildItemListJsonLd({ base: BASE, items: [] })).toBeNull();
  });

  it("uses pt urls for a product without translated content", () => {
    const data = buildItemListJsonLd({
      base: BASE,
      language: "en",
      items: [{ slugs: PARTIAL, name: "Print", translated: [] }],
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

  it("omits aggregateRating below the threshold", () => {
    const data = buildProductJsonLd({
      base: BASE,
      language: "pt",
      currency: "EUR",
      product,
      rating: { ratingValue: 5, reviewCount: 4 },
    });
    expect(data).not.toHaveProperty("aggregateRating");
    expect(
      buildProductJsonLd({ base: BASE, language: "pt", currency: "EUR", product, rating: null }),
    ).not.toHaveProperty("aggregateRating");
  });

  it("adds aggregateRating at the threshold without personal data", () => {
    const data = buildProductJsonLd({
      base: BASE,
      language: "pt",
      currency: "EUR",
      product,
      rating: { ratingValue: 4.4, reviewCount: 5 },
    });
    expect(data?.["aggregateRating"]).toEqual({
      "@type": "AggregateRating",
      ratingValue: 4.4,
      reviewCount: 5,
    });
    expect(JSON.stringify(data)).not.toMatch(/review"|author|reviewBody|displayName/i);
  });

  it("builds an Offer from server values", () => {
    const data = buildProductJsonLd({ base: BASE, language: "pt", currency: "EUR", product });
    expect(data).toMatchObject({
      "@type": "Product",
      name: "Print",
      description: "Desc",
      url: `${BASE}/pt/print/praia-azul`,
      offers: { "@type": "Offer", price: "19.90", priceCurrency: "EUR" },
    });
    expect(data?.["offers"]).toMatchObject({
      availability: "https://schema.org/InStock",
      itemCondition: "https://schema.org/NewCondition",
    });
    expect(data?.["brand"]).toEqual({ "@type": "Brand", name: "Memoria Print" });
    expect(data?.["offers"]).toMatchObject({ url: `${BASE}/pt/print/praia-azul` });
    expect(data?.["offers"]).not.toHaveProperty("offerCount");
    expect(data?.["offers"]).not.toHaveProperty("lowPrice");
    expect(data).not.toHaveProperty("sku");
    expect(data).not.toHaveProperty("image");
    expect(JSON.stringify(data)).not.toContain("shippingDetails");
    expect(JSON.stringify(data)).not.toContain("hasMerchantReturnPolicy");
  });

  it("adds absolute images and the sku only for a single variant", () => {
    const data = buildProductJsonLd({
      base: BASE,
      language: "pt",
      currency: "EUR",
      product: {
        ...product,
        variants: [{ priceCents: 1990, sku: "A" }],
        images: [{ url: "/media/a.jpg" }, { url: "https://cdn.example/b.jpg" }],
      },
    });
    expect(data?.["image"]).toEqual([`${BASE}/media/a.jpg`, "https://cdn.example/b.jpg"]);
    expect(data?.["sku"]).toBe("A");
  });

  it("uses the own-language url, matching the canonical", () => {
    const base = { base: BASE, currency: "EUR", product };
    const en = buildProductJsonLd({ ...base, language: "en" });
    expect(en?.["url"]).toBe(`${BASE}/en/print/blue-beach`);
    expect(en?.["offers"]).toMatchObject({ url: `${BASE}/en/print/blue-beach` });
    const es = buildProductJsonLd({ ...base, language: "es", url: `${BASE}/es/print/playa-azul` });
    expect(es?.["url"]).toBe(`${BASE}/es/print/playa-azul`);
    expect(es?.["offers"]).toMatchObject({ url: `${BASE}/es/print/playa-azul` });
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
    expect(data?.["offers"]).toEqual({
      "@type": "AggregateOffer",
      url: "https://memoriaprint.pt/pt/print/praia-azul",
      lowPrice: "1000",
      highPrice: "2500",
      offerCount: 2,
      priceCurrency: "JPY",
      availability: "https://schema.org/InStock",
      itemCondition: "https://schema.org/NewCondition",
    });
  });

  const priceOf = (cents: number[], currency: string) =>
    buildProductJsonLd({
      base: BASE,
      language: "pt",
      currency,
      product: {
        ...product,
        variants: cents.map((priceCents, i) => ({ priceCents, sku: `S${i}` })),
      },
    })?.["offers"];

  it("formats 0-decimal and 3-decimal currencies", () => {
    expect(priceOf([1999], "JPY")).toMatchObject({ "@type": "Offer", price: "1999" });
    expect(priceOf([1999], "KWD")).toMatchObject({ price: "1.999" });
    expect(priceOf([1000, 2500], "KWD")).toMatchObject({ lowPrice: "1.000", highPrice: "2.500" });
  });

  it("formats edge values", () => {
    expect(priceOf([1999], "EUR")).toMatchObject({ price: "19.99" });
    expect(priceOf([5], "EUR")).toMatchObject({ price: "0.05" });
    expect(priceOf([0], "EUR")).toMatchObject({ price: "0.00" });
  });

  it("finds low and high regardless of variant order", () => {
    expect(priceOf([2500, 1000, 1750], "EUR")).toMatchObject({
      "@type": "AggregateOffer",
      lowPrice: "10.00",
      highPrice: "25.00",
      offerCount: 3,
    });
  });

  it("omits image for an empty list and sku when blank or missing", () => {
    const base = { base: BASE, language: "pt" as const, currency: "EUR" };
    const empty = buildProductJsonLd({
      ...base,
      product: { ...product, variants: [{ priceCents: 100, sku: "" }], images: [] },
    });
    expect(empty).not.toHaveProperty("image");
    expect(empty).not.toHaveProperty("sku");
    const missing = buildProductJsonLd({
      ...base,
      product: {
        ...product,
        variants: [{ priceCents: 100 } as { priceCents: number; sku: string }],
      },
    });
    expect(missing).not.toHaveProperty("sku");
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

  it("ends a product trail with the canonical product url", () => {
    const product = { name: "Mar", slug: "mar" };
    const data = buildBreadcrumbJsonLd({
      base: BASE,
      language: "en",
      labels,
      collection: { name: "Praia", slug: "praia" },
      product,
    });
    expect(data["itemListElement"]).toEqual([
      { "@type": "ListItem", position: 1, name: "Início", item: `${BASE}/en` },
      { "@type": "ListItem", position: 2, name: "Coleções", item: `${BASE}/en/collection` },
      { "@type": "ListItem", position: 3, name: "Praia", item: `${BASE}/en/collection/praia` },
      {
        "@type": "ListItem",
        position: 4,
        name: "Mar",
        item: shopUrl(BASE, { language: "en", productSlug: "mar" }),
      },
    ]);
  });

  it("omits the collection level for a product without collection", () => {
    const data = buildBreadcrumbJsonLd({
      base: BASE,
      language: "pt",
      labels,
      product: { name: "Mar", slug: "mar" },
    });
    const items = data["itemListElement"] as { position: number; name: string }[];
    expect(items.map((item) => [item.position, item.name])).toEqual([
      [1, "Início"],
      [2, "Coleções"],
      [3, "Mar"],
    ]);
  });
});

describe("buildOrganizationJsonLd", () => {
  it("adds logo, area and an email-only contact point", () => {
    const data = buildOrganizationJsonLd({ name: "Memoria Print", url: `${BASE}/`, sameAs: [] });
    expect(data).toMatchObject({
      "@type": "Organization",
      logo: `${BASE}${LOGO_PATH}`,
      areaServed: "PT",
      contactPoint: { "@type": "ContactPoint", email: EMAIL_ADDRESS },
    });
    expect(JSON.stringify(data)).not.toContain("telephone");
    expect(data).not.toHaveProperty("sameAs");
  });

  it("keeps the logo path isolated and includes a non-empty sameAs", () => {
    const sameAs = ["https://instagram.com/x"];
    const data = buildOrganizationJsonLd({ name: "Memoria Print", url: BASE, sameAs });
    expect(data["logo"]).toBe(`${BASE}${LOGO_PATH}`);
    expect(data["sameAs"]).toEqual(sameAs);
  });
});

describe("buildWebSiteJsonLd", () => {
  it("declares a search action on the catalog search url", () => {
    expect(buildWebSiteJsonLd({ name: "Memoria Print", url: `${BASE}/` })).toMatchObject({
      "@type": "WebSite",
      potentialAction: {
        "@type": "SearchAction",
        target: { urlTemplate: `${BASE}/pt/colecao?q={search_term_string}` },
        "query-input": "required name=search_term_string",
      },
    });
  });
});

describe("pickProductOwner", () => {
  const owner = (id: string, countryCode: string) => ({ market: { id, countryCode } });
  const owners = [owner("b", "BR"), owner("p", "PT")];

  it("follows the default market the page renders with when no country is set", () => {
    expect(pickProductOwner(owners, "p", undefined)).toBe(owners[1]);
  });

  it("omits the owner when the default market does not sell the product", () => {
    expect(pickProductOwner([owner("b", "BR")], "p", undefined)).toBeUndefined();
    expect(pickProductOwner(owners, null, undefined)).toBeUndefined();
  });

  it("uses the requested country market", () => {
    expect(pickProductOwner(owners, "p", "BR")).toBe(owners[0]);
    expect(pickProductOwner(owners, "p", "ES")).toBeUndefined();
  });
});

describe("buildCollectionPageJsonLd", () => {
  it("links the canonical url and wraps the item list", () => {
    const data = buildCollectionPageJsonLd({
      base: BASE,
      language: "en",
      collectionSlug: "praia",
      name: "Praia",
      items: [{ slugs: SLUGS, name: "Print" }],
    });
    expect(data).toMatchObject({
      "@type": "CollectionPage",
      name: "Praia",
      url: `${BASE}/en/collection/praia`,
      mainEntity: { "@type": "ItemList" },
    });
    expect(data["mainEntity"]).not.toHaveProperty("@context");
  });

  it("lists items with positions and pt urls for untranslated products", () => {
    const data = buildCollectionPageJsonLd({
      base: BASE,
      language: "en",
      name: "Beach",
      items: [
        { slugs: SLUGS, name: "A", translated: [] },
        { slugs: { pt: "dois" }, name: "B", translated: ALL },
      ],
    });
    expect(data["mainEntity"]).toEqual({
      "@type": "ItemList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "A", url: `${BASE}/pt/print/praia-azul` },
        { "@type": "ListItem", position: 2, name: "B", url: `${BASE}/pt/print/dois` },
      ],
    });
  });

  it("drops the collection slug from the url when absent in en", () => {
    const data = buildCollectionPageJsonLd({
      base: BASE,
      language: "en",
      name: "All",
      items: [{ slugs: SLUGS, name: "A" }],
    });
    expect(data["url"]).toBe(`${BASE}/en/collection`);
    expect(data["url"]).not.toContain("praia");
  });

  it("covers the index and omits the entity without items", () => {
    const data = buildCollectionPageJsonLd({
      base: BASE,
      language: "pt",
      name: "Coleções",
      items: [],
    });
    expect(data["url"]).toBe(`${BASE}/pt/colecao`);
    expect(data).not.toHaveProperty("mainEntity");
  });
});

describe("catalogJsonLdDocuments", () => {
  const breadcrumb = { "@type": "BreadcrumbList" };
  const page = { "@type": "CollectionPage", mainEntity: { "@type": "ItemList" } };

  it("returns breadcrumb and collection page without a loose item list", () => {
    const docs = catalogJsonLdDocuments(false, breadcrumb, page);
    expect(docs).toEqual([breadcrumb, page]);
    expect(docs.map((doc) => doc["@type"])).not.toContain("ItemList");
    expect(docs[1]).toHaveProperty("mainEntity");
  });

  it("returns no documents when refined", () => {
    expect(catalogJsonLdDocuments(true, breadcrumb, page)).toEqual([]);
  });
});

describe("absoluteUrl", () => {
  it("resolves relative, keeps absolute and handles root and trailing slash", () => {
    expect(absoluteUrl(BASE, "/media/a.jpg")).toBe(`${BASE}/media/a.jpg`);
    expect(absoluteUrl(`${BASE}/`, "/media/a.jpg")).toBe(`${BASE}/media/a.jpg`);
    expect(absoluteUrl(BASE, "https://cdn.example/b.jpg")).toBe("https://cdn.example/b.jpg");
    expect(absoluteUrl(BASE, "/")).toBe(`${BASE}/`);
  });

  it("returns the input when the url cannot be resolved", () => {
    expect(absoluteUrl("not a base", "http://")).toBe("http://");
  });
});

describe("seo image helpers", () => {
  it("returns null for empty images and absolutizes the first one", () => {
    expect(firstImageUrl(BASE, [])).toBeNull();
    expect(firstImageUrl(BASE, [{ url: "/a.jpg" }, { url: "/b.jpg" }])).toBe(`${BASE}/a.jpg`);
  });

  it("picks the first cover inside the collection and falls back to any when unscoped", () => {
    const items = [
      { collectionId: "c1", image: null },
      { collectionId: "c2", image: { url: "/two.jpg" } },
      { collectionId: "c1", image: { url: "https://cdn.example/one.jpg" } },
    ];
    expect(collectionCoverUrl(BASE, items, "c1")).toBe("https://cdn.example/one.jpg");
    expect(collectionCoverUrl(BASE, items, undefined)).toBe(`${BASE}/two.jpg`);
    expect(collectionCoverUrl(BASE, items, "c3")).toBeNull();
  });
});

describe("serializeJsonLd", () => {
  it("escapes script-closing sequences", () => {
    const separators = `${String.fromCharCode(0x2028)}${String.fromCharCode(0x2029)}`;
    const name = `</script><script>alert(1)</script> & ${separators}`;
    const text = serializeJsonLd({ name });
    expect(text).not.toContain("</script>");
    expect(text).not.toContain("<");
    expect(text).not.toContain(String.fromCharCode(0x2028));
    expect(text).not.toContain(String.fromCharCode(0x2029));
    expect(JSON.parse(text).name).toBe(name);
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
        image: null,
        ogType: null,
        language: null,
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
        image: null,
        ogType: null,
        language: null,
      },
      fallback,
    );
    expect(head.links).toEqual([{ rel: "canonical", href: `${BASE}/pt/print/praia-azul` }]);
    expect(head.meta).toContainEqual({ name: "robots", content: "noindex,follow" });
  });
});

describe("buildShopHead open graph", () => {
  const fallback = { title: "T", description: "D" };
  const seo = (overrides: Partial<ShopSeo>): ShopSeo => ({
    canonical: `${BASE}/en/print/blue-beach`,
    alternates: [],
    title: "Beach",
    description: "Text",
    jsonLd: null,
    noindex: false,
    image: null,
    ogType: "product",
    language: "en",
    ...overrides,
  });
  const content = (head: ReturnType<typeof buildShopHead>, key: string) =>
    head.meta.find((item) => item["property"] === key || item["name"] === key)?.["content"];

  it("emits the full set with image, per language", () => {
    const image = `${BASE}/media/a.jpg`;
    const head = buildShopHead(seo({ image }), fallback);
    expect(content(head, "og:title")).toBe("Beach | Memoria Print");
    expect(content(head, "og:description")).toBe("Text");
    expect(content(head, "og:type")).toBe("product");
    expect(content(head, "og:url")).toBe(`${BASE}/en/print/blue-beach`);
    expect(content(head, "og:site_name")).toBe("Memoria Print");
    expect(content(head, "og:locale")).toBe("en_US");
    expect(head.meta.some((item) => item["property"] === "og:locale:alternate")).toBe(false);
    expect(content(head, "twitter:card")).toBe("summary_large_image");
    expect(content(head, "og:image")).toBe(image);
    expect(content(head, "twitter:image")).toBe(image);
    const es = buildShopHead(seo({ language: "es", ogType: "website" }), fallback);
    expect(content(es, "og:locale")).toBe("es_ES");
    expect(content(es, "og:type")).toBe("website");
  });

  it("uses a small card without image and no image tags", () => {
    const head = buildShopHead(seo({}), fallback);
    expect(content(head, "twitter:card")).toBe("summary");
    expect(content(head, "og:image")).toBeUndefined();
    expect(content(head, "twitter:image")).toBeUndefined();
    expect(
      content(buildShopHead(seo({ ogType: null, language: null }), fallback), "og:locale"),
    ).toBe("pt_PT");
  });

  it("maps each language to its og:locale and defaults to pt_PT and website", () => {
    expect(content(buildShopHead(seo({ language: "pt" }), fallback), "og:locale")).toBe("pt_PT");
    expect(content(buildShopHead(seo({ language: "en" }), fallback), "og:locale")).toBe("en_US");
    expect(content(buildShopHead(seo({ language: "es" }), fallback), "og:locale")).toBe("es_ES");
    const none = buildShopHead(seo({ language: null, ogType: null }), fallback);
    expect(content(none, "og:locale")).toBe("pt_PT");
    expect(content(none, "og:type")).toBe("website");
  });

  it("falls back to the default title and description in og tags", () => {
    const head = buildShopHead(seo({ title: null, description: null }), fallback);
    expect(content(head, "og:title")).toBe("T");
    expect(content(head, "og:description")).toBe("D");
  });

  it("keeps og tags alongside robots noindex,follow when seo is noindex", () => {
    const head = buildShopHead(seo({ noindex: true }), fallback);
    expect(head.meta).toContainEqual({ name: "robots", content: "noindex,follow" });
    for (const key of OG_META) expect(content(head, key)).toBeDefined();
  });

  it("emits no open graph and stays noindex without seo", () => {
    const head = buildShopHead(undefined, fallback);
    for (const key of OG_META) expect(content(head, key)).toBeUndefined();
    expect(head.meta).toContainEqual({ name: "robots", content: ROBOTS_NOINDEX_FOLLOW });
  });
});

describe("sitemap", () => {
  const input = {
    base: BASE,
    markets: [pt],
    productsByMarket: {
      [PT_ID]: [
        { ...PARTIAL, translated: ALL },
        { pt: "esgotado", sellable: false },
        { pt: "vendavel", sellable: true },
        { ...SLUGS, pt: "sem-traducao", translated: [] },
        { ...SLUGS, pt: "so-es", en: "only-es", translated: ["es"] as Language[] },
      ],
      [BR_ID]: [{ pt: "outro-print" }],
    },
    collectionSlugs: ["praia", "praia"],
  };
  const entries = buildShopSitemapEntries(input);

  it("emits en and es urls only for products translated and slugged in that language", () => {
    const text = entries.join("\n");
    expect(text).toContain(`<loc>${BASE}/pt/print/praia-azul</loc>`);
    expect(text).toContain(`<loc>${BASE}/en/print/blue-beach</loc>`);
    expect(text).not.toContain("/es/print/praia-azul");
    expect(text).not.toContain("/en/print/praia-azul");
    expect(text).toContain(`<loc>${BASE}/pt/print/sem-traducao</loc>`);
    expect(text).not.toContain("/en/print/sem-traducao");
    expect(text).not.toContain("/es/print/sem-traducao");
    expect(text).toContain(`<loc>${BASE}/es/print/playa-azul</loc>`);
    expect(text).not.toContain("/en/print/only-es");
  });

  it("keeps sitemap alternates identical to the head alternates", () => {
    const text = entries.join("\n");
    const links = buildProductAlternates(BASE, { ...SLUGS, pt: "so-es", en: "only-es" }, ["es"]);
    for (const link of links) {
      expect(text).toContain(`hreflang="${link.hreflang}" href="${link.href}"`);
    }
  });

  it("lists en and es for a fully translated product with x-default on en", () => {
    const only = buildShopSitemapEntries({
      ...input,
      productsByMarket: { [PT_ID]: [{ ...SLUGS, translated: ALL }] },
    }).join("\n");
    expect(only).toContain(`<loc>${BASE}/es/print/playa-azul</loc>`);
    expect(only).toContain(`hreflang="x-default" href="${BASE}/en/print/blue-beach"`);
    expect(only).toContain(`hreflang="es" href="${BASE}/es/print/playa-azul"`);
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
    expect(text).toContain(`hreflang="en" href="${BASE}/en/print/blue-beach"`);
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
