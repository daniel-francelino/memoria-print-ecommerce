import { describe, expect, it } from "vitest";
import { publishedShowcaseSchema } from "@/lib/shared/content/schemas";

const ID = "3de334f8-b629-476d-8087-0d135d48d74c";
const translated = { pt: "x", en: "x", es: "x" };
const paragraph = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});
const emptyDoc = { type: "doc", content: [{ type: "paragraph" }] };

const product = (extra: Record<string, unknown>) => ({
  id: ID,
  artCode: "A1",
  offer: "authorial",
  collectionId: null,
  featured: false,
  sortOrder: 0,
  title: translated,
  text: translated,
  alt: translated,
  image: null,
  price: null,
  ...extra,
});

describe("publishedShowcaseSchema product description", () => {
  it("keeps the rich description of a published product", () => {
    const description = { pt: paragraph("Ribeira"), en: emptyDoc, es: emptyDoc };
    const parsed = publishedShowcaseSchema.parse({
      collections: [],
      products: [product({ description })],
    });
    expect(parsed.products[0]?.description?.pt).toEqual(paragraph("Ribeira"));
  });

  it("accepts releases published before the description existed", () => {
    const parsed = publishedShowcaseSchema.parse({ collections: [], products: [product({})] });
    expect(parsed.products[0]?.description).toBeUndefined();
  });
});
