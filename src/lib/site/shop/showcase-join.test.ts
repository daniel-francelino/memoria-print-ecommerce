import { describe, expect, it } from "vitest";
import type { PublishedSite } from "@/lib/shared/content/types";
import { emptyRich, type RichDoc } from "@/lib/shared/content/richtext";
import { catalogItemSchema, type CatalogItem } from "@/lib/site/shop/catalog-types";
import { buildListing, displayTitleOf, sitemapProductsOf } from "./showcase-join";

const ID = "22222222-2222-4222-8222-222222222222";
const OTHER_ID = "33333333-3333-4333-8333-333333333333";
const ERP_NAME = "Praia Azul";

type Product = PublishedSite["showcase"]["products"][number];

const product = (overrides: Partial<Product> = {}): Product => ({
  id: ID,
  artCode: "MP-1",
  offer: "authorial",
  collectionId: null,
  featured: false,
  sortOrder: 0,
  title: { pt: "", en: "", es: "" },
  text: { pt: "", en: "", es: "" },
  alt: { pt: "", en: "", es: "" },
  image: null,
  price: null,
  ...overrides,
});

const siteOf = (...products: Product[]) => ({
  media: {},
  showcase: { collections: [], products },
});

const offer = (name: string): CatalogItem =>
  catalogItemSchema.parse({
    id: ID,
    name,
    slug: "praia-azul",
    slugs: { pt: "praia-azul" },
    fromPriceCents: 100,
    variantCount: 1,
    image: null,
  });

describe("displayTitleOf", () => {
  it("prefers the own title, then the erp name, then pt, then the art code", () => {
    const titled = product({ title: { pt: "Pt", en: "En", es: " " } });
    expect(displayTitleOf(titled, ERP_NAME)).toEqual({ pt: "Pt", en: "En", es: ERP_NAME });
    expect(displayTitleOf(titled, null)).toEqual({ pt: "Pt", en: "En", es: "Pt" });
    expect(displayTitleOf(product(), ERP_NAME)).toEqual({
      pt: ERP_NAME,
      en: ERP_NAME,
      es: ERP_NAME,
    });
    expect(displayTitleOf(product(), null)).toEqual({ pt: "MP-1", en: "MP-1", es: "MP-1" });
  });
});

describe("buildListing names", () => {
  const request = {};
  it("never leaves a blank name when title.pt is empty", () => {
    const listing = buildListing(siteOf(product()), request, {
      currency: "EUR",
      items: [offer(ERP_NAME)],
    });
    expect(listing.items[0]?.title).toEqual({ pt: ERP_NAME, en: ERP_NAME, es: ERP_NAME });
  });

  it("falls back to the art code for a product that is not offered", () => {
    const listing = buildListing(siteOf(product()), request, null);
    expect(listing.items[0]?.title.pt).toBe("MP-1");
  });
});

describe("sitemapProductsOf", () => {
  const grouped = new Map([
    [ID, { pt: "praia-azul", en: "blue-beach", es: "playa-azul" }],
    [OTHER_ID, { pt: "outro" }],
  ]);
  const sellable = new Map([[OTHER_ID, false]]);
  const doc = (text: string): RichDoc => ({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  });

  it("fills translated per product, known and empty when the product is not published", () => {
    const site = siteOf(
      product({
        title: { pt: "", en: "Beach", es: "  " },
        description: { ...emptyRich(), pt: doc("Pt"), en: doc("En"), es: doc("Es") },
      }),
    );
    const products = sitemapProductsOf(grouped, sellable, site);
    expect(products[ID]?.translated).toEqual(["en"]);
    expect(products[ID]).not.toHaveProperty("sellable");
    expect(products[OTHER_ID]).toMatchObject({ pt: "outro", sellable: false, translated: [] });
  });

  it("skips products without a pt slug", () => {
    const products = sitemapProductsOf(new Map([[ID, { en: "x" }]]), new Map(), siteOf());
    expect(products).toEqual({});
  });
});
