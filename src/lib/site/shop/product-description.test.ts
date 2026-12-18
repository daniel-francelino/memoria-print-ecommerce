import { describe, expect, it } from "vitest";
import {
  emptyDoc,
  emptyRich,
  type RichDoc,
  type RichTranslatable,
} from "@/lib/shared/content/richtext";
import { productDescriptionSchema } from "@/lib/shared/content/product-description";
import type { PublishedSite } from "@/lib/shared/content/types";
import { CatalogStatus, type ShopProduct } from "@/lib/site/shop/catalog-types";
import {
  descriptionDoc,
  descriptionLinkResolver,
  descriptionOf,
  descriptionPlainText,
} from "./product-description";
import { withProductImages } from "./showcase-join";

const IMAGE_ID = "11111111-1111-4111-8111-111111111111";
const PRODUCT_ID = "22222222-2222-4222-8222-222222222222";

const doc = (...paragraphs: string[]): RichDoc => ({
  type: "doc",
  content: paragraphs.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })),
});

const description = (pt: string, en = ""): RichTranslatable => ({
  pt: doc(pt),
  en: en ? doc(en) : emptyDoc(),
  es: emptyDoc(),
});

describe("descriptionDoc", () => {
  it("uses the requested language when filled", () => {
    expect(descriptionDoc(description("Olá", "Hello"), "en")).toEqual(doc("Hello"));
  });

  it("falls back to pt when the language is empty", () => {
    expect(descriptionDoc(description("Olá"), "es")).toEqual(doc("Olá"));
  });

  it("returns null when everything is empty or missing", () => {
    expect(descriptionDoc(emptyRich(), "pt")).toBeNull();
    expect(descriptionDoc(undefined, "pt")).toBeNull();
  });

  it("drops image nodes", () => {
    const withImage: RichTranslatable = {
      ...emptyRich(),
      pt: {
        type: "doc",
        content: [
          { type: "image", attrs: { versionId: IMAGE_ID } },
          { type: "paragraph", content: [{ type: "text", text: "Texto" }] },
        ],
      },
    };
    expect(descriptionDoc(withImage, "pt")).toEqual(doc("Texto"));
  });

  it("drops imageText nodes", () => {
    const withImageText: RichTranslatable = {
      ...emptyRich(),
      pt: {
        type: "doc",
        content: [
          {
            type: "imageText",
            attrs: { versionId: IMAGE_ID },
            content: [{ type: "paragraph", content: [{ type: "text", text: "Dentro" }] }],
          },
          { type: "paragraph", content: [{ type: "text", text: "Texto" }] },
        ],
      },
    };
    expect(descriptionDoc(withImageText, "pt")).toEqual(doc("Texto"));
  });
});

describe("descriptionPlainText", () => {
  it("flattens paragraphs of the pt text", () => {
    expect(descriptionPlainText(description("Um.\n", "x"))).toBe("Um.");
    expect(descriptionPlainText({ ...emptyRich(), pt: doc("Um.", "Dois.") })).toBe("Um. Dois.");
  });

  it("is null when empty", () => {
    expect(descriptionPlainText(emptyRich())).toBeNull();
  });
});

describe("descriptionOf", () => {
  it("fills the missing languages with empty documents", () => {
    expect(descriptionOf({ pt: doc("a") })).toEqual({ ...emptyRich(), pt: doc("a") });
    expect(descriptionOf(undefined)).toEqual(emptyRich());
  });
});

describe("descriptionLinkResolver", () => {
  const resolve = descriptionLinkResolver("pt");
  it("allows https urls and site paths", () => {
    expect(resolve({ kind: "url", url: "https://a.pt" })?.href).toBe("https://a.pt");
    expect(resolve({ kind: "url", url: "/catalog" })?.href).toBe("/catalog");
  });

  it("rejects unsafe or unresolvable targets", () => {
    expect(resolve({ kind: "url", url: "javascript:alert(1)" })).toBeNull();
    expect(resolve({ kind: "url", url: "//evil.com" })).toBeNull();
    expect(resolve({ kind: "page", pageId: PRODUCT_ID })).toBeNull();
    expect(resolve(null)).toBeNull();
  });
});

describe("productDescriptionSchema", () => {
  it("accepts text and rejects images", () => {
    expect(productDescriptionSchema.safeParse(description("ok")).success).toBe(true);
    const bad = {
      ...emptyRich(),
      pt: { type: "doc", content: [{ type: "image", attrs: { versionId: IMAGE_ID } }] },
    };
    expect(productDescriptionSchema.safeParse(bad).success).toBe(false);
  });
});

describe("same description on available and unavailable pages", () => {
  const site = {
    media: {},
    showcase: {
      collections: [],
      products: [
        {
          id: PRODUCT_ID,
          artCode: "A1",
          offer: "authorial",
          collectionId: null,
          featured: false,
          sortOrder: 0,
          title: { pt: "T", en: "", es: "" },
          text: { pt: "", en: "", es: "" },
          alt: { pt: "", en: "", es: "" },
          description: description("Descrição", "Description"),
          image: null,
          price: null,
        },
      ],
    },
  } satisfies Pick<PublishedSite, "media" | "showcase">;

  const available: ShopProduct = {
    status: CatalogStatus.Ok,
    currency: "EUR",
    product: {
      id: PRODUCT_ID,
      name: "T",
      slug: "t",
      slugs: { pt: "t" },
      description: "ERP text ignored",
      images: [],
      variants: [
        {
          id: IMAGE_ID,
          sku: "s",
          priceCents: 100,
          previousPriceCents: null,
          leadTimeDays: null,
          options: [],
        },
      ],
    },
  };
  const unavailable: ShopProduct = {
    status: CatalogStatus.ItemUnavailable,
    currency: null,
    product: null,
  };

  it("reads the same source for both", () => {
    const one = withProductImages(available, site, PRODUCT_ID);
    const two = withProductImages(unavailable, site, PRODUCT_ID);
    expect(one.product?.richDescription).toEqual(two.showcase?.description);
    expect(one.product?.description).toBe("Descrição");
  });
});
