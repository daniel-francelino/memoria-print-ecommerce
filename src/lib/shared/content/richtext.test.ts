import { describe, expect, it } from "vitest";
import { productDescriptionSchema } from "./product-description";
import { docImages, richDocSchema, type RichDoc, type RichNode } from "./richtext";

const ID = "11111111-1111-4111-8111-111111111111";

const paragraph = (text: string): RichNode => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});

const imageText = (side?: string, content: RichNode[] = [paragraph("Texto")]): RichNode => ({
  type: "imageText",
  attrs: { versionId: ID, alt: "", ...(side ? { side } : {}) },
  content,
});

const doc = (...content: RichNode[]): RichDoc => ({ type: "doc", content });

describe("imageText schema", () => {
  const schema = richDocSchema(1000);

  it("accepts headings, paragraphs and lists and defaults side", () => {
    const list: RichNode = {
      type: "bulletList",
      content: [{ type: "listItem", content: [paragraph("a")] }],
    };
    const result = schema.safeParse(
      doc(imageText(undefined, [{ type: "heading", attrs: { level: 2 }, content: [] }, list])),
    );
    expect(result.success).toBe(true);
    const node = result.success ? result.data.content[0] : null;
    expect(node?.attrs?.["side"]).toBe("left");
  });

  it("rejects invalid side, bad versionId, empty and disallowed children", () => {
    expect(schema.safeParse(doc(imageText("top"))).success).toBe(false);
    expect(
      schema.safeParse(doc({ ...imageText(), attrs: { versionId: "x", alt: "" } })).success,
    ).toBe(false);
    expect(schema.safeParse(doc(imageText("left", []))).success).toBe(false);
    expect(schema.safeParse(doc(imageText("left", [{ type: "horizontalRule" }]))).success).toBe(
      false,
    );
  });

  it("keeps documents without imageText valid", () => {
    expect(schema.safeParse(doc(paragraph("ola"))).success).toBe(true);
  });

  it("is rejected by the product description", () => {
    const value = { pt: doc(imageText("left")), en: doc(paragraph("")), es: doc(paragraph("")) };
    expect(productDescriptionSchema.safeParse(value).success).toBe(false);
  });
});

describe("docImages", () => {
  it("collects image and imageText version ids", () => {
    const other = "22222222-2222-4222-8222-222222222222";
    const result = docImages(
      doc(imageText("right"), { type: "image", attrs: { versionId: other } }, paragraph("x")),
    );
    expect(result).toEqual([ID, other]);
  });
});
