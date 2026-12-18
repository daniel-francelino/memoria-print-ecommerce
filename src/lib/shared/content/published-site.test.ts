import { describe, expect, it } from "vitest";
import { parsePublishedSite } from "@/lib/shared/content/published";
import { publishedShowcaseSchema } from "@/lib/shared/content/schemas";

const ID = "3de334f8-b629-476d-8087-0d135d48d74c";
const CATEGORY = "0f1a2b3c-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const BLOCK = "7b1c2d3e-4f50-4a61-8b72-93a4b5c6d7e8";
const VERSION = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";
const tr = { pt: "x", en: "x", es: "x" };
const settings = {
  contacts: { whatsapp: "351912345678", email: "a@example.test", siteUrl: "https://example.test" },
  social: { instagram: "", pinterest: "", tiktok: "" },
  languages: { active: ["pt", "en", "es"], fallback: "pt", inUrl: true },
  seo_defaults: { title: tr, description: tr, ogImage: null },
  message_templates: { generic: tr, custom: tr, perPrint: tr },
  announcement: { enabled: false, text: tr, startsOn: null, endsOn: null },
};
const doc = { type: "doc", content: [{ type: "paragraph" }] };

const product = (extra: Record<string, unknown>) => ({
  id: ID,
  artCode: "A1",
  offer: "authorial",
  collectionId: null,
  featured: false,
  sortOrder: 0,
  title: tr,
  text: tr,
  alt: tr,
  image: null,
  price: null,
  ...extra,
});

const release = (format: number, showcase: Record<string, unknown>) => ({
  number: 1,
  publishedAt: "2027-02-23T00:00:00Z",
  content: {
    format,
    settings,
    showcase,
    pages: [],
  },
});

describe("published showcase formats", () => {
  it("parses a format 6 release without blocks", () => {
    const site = parsePublishedSite(release(6, { collections: [], products: [product({})] }));
    expect(site).not.toBeNull();
    expect(site?.showcase.blocks).toBeUndefined();
    expect(site?.showcase.categoryBlocks).toBeUndefined();
    expect(site?.showcase.products[0]?.categoryId).toBeUndefined();
  });

  it("parses a format 7 release with blocks and category links", () => {
    const site = parsePublishedSite(
      release(7, {
        collections: [],
        products: [product({ categoryId: CATEGORY })],
        blocks: [
          {
            id: BLOCK,
            kind: "size_guide",
            title: null,
            body: { pt: doc, en: doc, es: doc },
            imageAlt: tr,
            image: { versionId: VERSION, width: 10, height: 20 },
            images: [{ versionId: VERSION }],
          },
        ],
        categoryBlocks: {
          [CATEGORY]: { details: null, learnMore: null, comparison: null, sizeGuide: BLOCK },
        },
      }),
    );
    expect(site?.showcase.products[0]?.categoryId).toBe(CATEGORY);
    expect(site?.showcase.blocks?.[0]?.kind).toBe("size_guide");
    expect(site?.showcase.categoryBlocks?.[CATEGORY]?.sizeGuide).toBe(BLOCK);
  });

  it("accepts an empty format 7 showcase", () => {
    const parsed = publishedShowcaseSchema.parse({
      collections: [],
      products: [],
      blocks: [],
      categoryBlocks: {},
    });
    expect(parsed.blocks).toEqual([]);
  });

  it("rejects an unknown block kind", () => {
    const result = publishedShowcaseSchema.safeParse({
      collections: [],
      products: [],
      blocks: [
        { id: BLOCK, kind: "other", title: null, body: {}, imageAlt: tr, image: null, images: [] },
      ],
    });
    expect(result.success).toBe(false);
  });
});
