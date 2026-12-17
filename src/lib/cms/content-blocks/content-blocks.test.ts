import { describe, expect, it } from "vitest";
import { emptyDoc, emptyRich, type RichDoc } from "@/lib/shared/content/richtext";
import {
  addComparisonColumn,
  blockImageIds,
  emptyComparison,
  removeComparisonColumn,
  saveContentBlockSchema,
  sameSelection,
  toSelection,
} from "./content-blocks";

const ID = "11111111-1111-4111-8111-111111111111";
const text = (value: string): RichDoc => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: value }] }],
});
const rich = (pt: string) => ({ ...emptyRich(), pt: text(pt) });
const words = { pt: "Olá", en: "", es: "" };
const base = { id: null, name: "Bloco", version: 0, imageAlt: { pt: "", en: "", es: "" } };

describe("saveContentBlockSchema", () => {
  it("accepts details with a Portuguese body and no title", () => {
    const result = saveContentBlockSchema.safeParse({
      ...base,
      kind: "details",
      title: null,
      body: rich("Papel"),
      imageVersionId: null,
    });
    expect(result.success).toBe(true);
  });

  it("rejects details with an empty Portuguese body", () => {
    const result = saveContentBlockSchema.safeParse({
      ...base,
      kind: "details",
      title: null,
      body: emptyRich(),
      imageVersionId: null,
    });
    expect(result.success).toBe(false);
  });

  it("requires a Portuguese title for learn_more", () => {
    const result = saveContentBlockSchema.safeParse({
      ...base,
      kind: "learn_more",
      title: { pt: "", en: "x", es: "" },
      body: rich("Texto"),
      imageVersionId: null,
    });
    expect(result.success).toBe(false);
  });

  it("accepts a size guide with only an image", () => {
    const result = saveContentBlockSchema.safeParse({
      ...base,
      kind: "size_guide",
      title: null,
      body: emptyRich(),
      imageVersionId: ID,
    });
    expect(result.success).toBe(true);
  });

  it("rejects a size guide with neither image nor text", () => {
    const result = saveContentBlockSchema.safeParse({
      ...base,
      kind: "size_guide",
      title: null,
      body: emptyRich(),
      imageVersionId: null,
    });
    expect(result.success).toBe(false);
  });

  it("rejects a name over 80 characters and an image on details", () => {
    const long = saveContentBlockSchema.safeParse({
      ...base,
      name: "x".repeat(81),
      kind: "details",
      title: null,
      body: rich("a"),
      imageVersionId: null,
    });
    const image = saveContentBlockSchema.safeParse({
      ...base,
      kind: "details",
      title: null,
      body: rich("a"),
      imageVersionId: ID,
    });
    expect(long.success).toBe(false);
    expect(image.success).toBe(false);
  });

  it("requires the Portuguese column heading and equal column counts in comparison", () => {
    const comparison = emptyComparison();
    const empty = saveContentBlockSchema.safeParse({
      ...base,
      kind: "comparison",
      title: words,
      body: comparison,
      imageVersionId: null,
    });
    expect(empty.success).toBe(false);

    const filled = emptyComparison();
    filled.pt.columns.forEach((column, index) => (column.heading = `Coluna ${index}`));
    const ok = saveContentBlockSchema.safeParse({
      ...base,
      kind: "comparison",
      title: words,
      body: filled,
      imageVersionId: null,
    });
    expect(ok.success).toBe(true);

    const uneven = { ...filled, en: { ...filled.en, columns: filled.en.columns.slice(0, 1) } };
    const bad = saveContentBlockSchema.safeParse({
      ...base,
      kind: "comparison",
      title: words,
      body: uneven,
      imageVersionId: null,
    });
    expect(bad.success).toBe(false);
  });
});

describe("comparison columns", () => {
  it("adds up to 3 columns in every language and removes down to 2", () => {
    const three = addComparisonColumn(emptyComparison());
    expect(three.pt.columns).toHaveLength(3);
    expect(three.es.columns).toHaveLength(3);
    expect(addComparisonColumn(three).pt.columns).toHaveLength(3);
    const two = removeComparisonColumn(three, 0);
    expect(two.en.columns).toHaveLength(2);
    expect(removeComparisonColumn(two, 0).pt.columns).toHaveLength(2);
  });
});

describe("blockImageIds", () => {
  it("collects the image column, rich text images and comparison images once", () => {
    const doc: RichDoc = {
      type: "doc",
      content: [{ type: "image", attrs: { versionId: ID, alt: "", align: "center" } }],
    };
    expect(blockImageIds(ID, { pt: doc, en: emptyDoc(), es: emptyDoc() }, "size_guide")).toEqual([
      ID,
    ]);
    const comparison = emptyComparison();
    const first = comparison.en.columns[0];
    if (first) first.image_version_id = ID;
    expect(blockImageIds(null, comparison, "comparison")).toEqual([ID]);
  });
});

describe("category selection", () => {
  it("compares selections by kind", () => {
    const a = toSelection({ details: ID });
    expect(sameSelection(a, toSelection({ details: ID }))).toBe(true);
    expect(sameSelection(a, toSelection({}))).toBe(false);
  });
});
