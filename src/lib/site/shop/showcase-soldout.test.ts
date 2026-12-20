import { describe, expect, it } from "vitest";
import type { PublishedSite } from "@/lib/shared/content/types";
import { CatalogStatus, type ShopProduct } from "@/lib/site/shop/catalog-types";
import { withProductImages } from "./showcase-join";

const ID = "22222222-2222-4222-8222-222222222222";
const ART_CODE = "MP-9";

type Product = PublishedSite["showcase"]["products"][number];

const published = (title: Product["title"]): Product => ({
  id: ID,
  artCode: ART_CODE,
  offer: "authorial",
  collectionId: null,
  featured: false,
  sortOrder: 0,
  title,
  text: { pt: "", en: "", es: "" },
  alt: { pt: "", en: "", es: "" },
  image: null,
  price: null,
});

const siteOf = (product: Product) => ({
  media: {},
  showcase: { collections: [], products: [product] },
});

const soldOut: ShopProduct = {
  status: CatalogStatus.ItemUnavailable,
  currency: null,
  product: null,
};

describe("sold-out showcase title", () => {
  it("uses the pt title when it is filled", () => {
    const site = siteOf(published({ pt: "Praia", en: "", es: "" }));
    const title = withProductImages(soldOut, site, ID).showcase?.title;
    expect(title).toEqual({ pt: "Praia", en: "Praia", es: "Praia" });
  });

  it("never leaves a blank title when title.pt is empty", () => {
    const site = siteOf(published({ pt: "  ", en: "", es: "" }));
    const title = withProductImages(soldOut, site, ID).showcase?.title;
    expect(title).toEqual({ pt: ART_CODE, en: ART_CODE, es: ART_CODE });
  });

  it("has no showcase when the product is not published", () => {
    const site = { media: {}, showcase: { collections: [], products: [] } };
    expect(withProductImages(soldOut, site, ID).showcase).toBeNull();
  });
});
