import { describe, expect, it } from "vitest";
import type { JsonValue, PublishedSite } from "@/lib/shared/content/types";
import { CatalogStatus, type ShopProduct } from "@/lib/site/shop/catalog-types";
import { withProductImages } from "./showcase-join";

const PRODUCT_ID = "22222222-2222-4222-8222-222222222222";
const OTHER_ID = "33333333-3333-4333-8333-333333333333";
const CATEGORY_ID = "44444444-4444-4444-8444-444444444444";
const EMPTY_CATEGORY_ID = "55555555-5555-4555-8555-555555555555";
const DETAILS_ID = "66666666-6666-4666-8666-666666666666";
const GUIDE_ID = "77777777-7777-4777-8777-777777777777";
const COMPARE_ID = "88888888-8888-4888-8888-888888888888";
const IMAGE_ID = "99999999-9999-4999-8999-999999999999";
const MISSING_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

type Site = Pick<PublishedSite, "media" | "showcase">;

const para = (text: string): JsonValue => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});
const doc = (...nodes: JsonValue[]): JsonValue => ({ type: "doc", content: nodes });
const empty: JsonValue = { type: "doc", content: [{ type: "paragraph" }] };
const text = (pt: string, en = "", es = "") => ({ pt, en, es });

const product = (id: string, categoryId: string | null) => ({
  id,
  artCode: id.slice(0, 4),
  offer: "authorial" as const,
  collectionId: null,
  categoryId,
  featured: false,
  sortOrder: 0,
  title: text("T"),
  text: text(""),
  alt: text(""),
  image: null,
  price: null,
});

const makeSite = (overrides: Partial<Site["showcase"]> = {}): Site => ({
  media: {
    [IMAGE_ID]: { small: "s.webp", large: "l.webp", width: 800, height: 600 },
  },
  showcase: {
    collections: [],
    products: [product(PRODUCT_ID, CATEGORY_ID), product(OTHER_ID, EMPTY_CATEGORY_ID)],
    blocks: [
      {
        id: DETAILS_ID,
        kind: "details",
        title: text("Detalhes", "Details"),
        body: { pt: doc(para("Papel")), en: empty, es: empty },
        imageAlt: text("", "", ""),
        image: null,
        images: [],
      },
      {
        id: GUIDE_ID,
        kind: "size_guide",
        title: null,
        body: {
          pt: doc(
            { type: "image", attrs: { versionId: IMAGE_ID, alt: "" } },
            { type: "image", attrs: { versionId: MISSING_ID, alt: "" } },
          ),
          en: empty,
          es: empty,
        },
        imageAlt: text("Guia", "Guide"),
        image: { versionId: IMAGE_ID, width: 800, height: 600 },
        images: [{ versionId: IMAGE_ID }],
      },
      {
        id: COMPARE_ID,
        kind: "comparison",
        title: text("Comparar"),
        body: {
          pt: {
            subtitle: "Sub",
            columns: [
              { heading: "A", note: "n", image_version_id: IMAGE_ID, bullets: doc(para("x")) },
              { heading: "B", note: "", image_version_id: null, bullets: doc(para("y")) },
            ],
          },
          en: {
            subtitle: "",
            columns: [
              { heading: "A en", note: "", image_version_id: null, bullets: empty },
              { heading: "", note: "", image_version_id: null, bullets: empty },
            ],
          },
          es: { subtitle: "", columns: [] },
        },
        imageAlt: text(""),
        image: null,
        images: [],
      },
    ],
    categoryBlocks: {
      [CATEGORY_ID]: {
        details: DETAILS_ID,
        learnMore: null,
        comparison: COMPARE_ID,
        sizeGuide: GUIDE_ID,
      },
      [EMPTY_CATEGORY_ID]: { details: null, learnMore: null, comparison: null, sizeGuide: null },
    },
    ...overrides,
  },
});

const detail = (id: string): ShopProduct => ({
  status: CatalogStatus.Ok,
  currency: "EUR",
  product: {
    id,
    name: "T",
    slug: "t",
    slugs: { pt: "t" },
    description: null,
    images: [],
    variants: [
      {
        id: IMAGE_ID,
        sku: "s",
        priceCents: 1500,
        previousPriceCents: 2000,
        leadTimeDays: 3,
        options: [{ attribute: "Size", option: "A4" }],
      },
    ],
  },
});

describe("contentBlocks on the product read path", () => {
  it("inherits blocks from the product category", () => {
    const blocks = withProductImages(detail(PRODUCT_ID), makeSite(), PRODUCT_ID).product
      ?.contentBlocks;
    expect(blocks?.details?.title).toEqual(text("Detalhes", "Details", "Detalhes"));
    expect(blocks?.learnMore).toBeNull();
    expect(blocks?.comparison?.columns).toHaveLength(2);
    expect(blocks?.sizeGuide).not.toBeNull();
  });

  it("omits contentBlocks when the category has no block", () => {
    const result = withProductImages(detail(OTHER_ID), makeSite(), OTHER_ID);
    expect(result.product).not.toHaveProperty("contentBlocks");
  });

  it("omits contentBlocks when the product has no category", () => {
    const site = makeSite({ products: [product(PRODUCT_ID, null)] });
    expect(withProductImages(detail(PRODUCT_ID), site, PRODUCT_ID).product).not.toHaveProperty(
      "contentBlocks",
    );
  });

  it("falls back to pt per empty field", () => {
    const blocks = withProductImages(detail(PRODUCT_ID), makeSite(), PRODUCT_ID).product
      ?.contentBlocks;
    expect(blocks?.details?.body?.en).toEqual(doc(para("Papel")));
    const [first, second] = blocks?.comparison?.columns ?? [];
    expect(first?.heading).toEqual(text("A", "A en", "A"));
    expect(first?.note).toEqual(text("n", "n", "n"));
    expect(second?.heading).toEqual(text("B", "B", "B"));
    expect(blocks?.comparison?.subtitle).toEqual(text("Sub", "Sub", "Sub"));
    expect(second?.bullets?.es).toEqual(doc(para("y")));
  });

  it("resolves images from the media map and drops unknown ones", () => {
    const blocks = withProductImages(detail(PRODUCT_ID), makeSite(), PRODUCT_ID).product
      ?.contentBlocks;
    expect(blocks?.sizeGuide?.image).toEqual({
      url: "l.webp",
      thumbUrl: "s.webp",
      width: 800,
      height: 600,
      alt: text("Guia", "Guide", "Guia"),
    });
    expect(blocks?.sizeGuide?.body?.pt).toEqual(
      doc({
        type: "image",
        attrs: { versionId: IMAGE_ID, alt: "", src: "l.webp", thumbSrc: "s.webp" },
      }),
    );
    expect(blocks?.comparison?.columns[0]?.image?.url).toBe("l.webp");
    expect(blocks?.comparison?.columns[1]?.image).toBeNull();
  });

  it("gives no contentBlocks for a snapshot without blocks (format 6)", () => {
    const site = makeSite({ blocks: undefined, categoryBlocks: undefined });
    const result = withProductImages(detail(PRODUCT_ID), site, PRODUCT_ID);
    expect(result.product).not.toHaveProperty("contentBlocks");
  });

  it("ignores a block linked under the wrong kind", () => {
    const site = makeSite({
      categoryBlocks: {
        [CATEGORY_ID]: { details: GUIDE_ID, learnMore: null, comparison: null, sizeGuide: null },
      },
    });
    const result = withProductImages(detail(PRODUCT_ID), site, PRODUCT_ID);
    expect(result.product).not.toHaveProperty("contentBlocks");
  });

  it("leaves price and variants identical", () => {
    const base = detail(PRODUCT_ID);
    const withBlocks = withProductImages(base, makeSite(), PRODUCT_ID).product;
    const without = withProductImages(
      base,
      makeSite({ blocks: undefined, categoryBlocks: undefined }),
      PRODUCT_ID,
    ).product;
    expect(withBlocks?.variants).toEqual(base.product?.variants);
    expect(withBlocks?.variants).toEqual(without?.variants);
    expect(withBlocks?.slug).toBe(without?.slug);
  });
});
