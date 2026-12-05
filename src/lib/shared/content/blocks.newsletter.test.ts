import { describe, expect, it } from "vitest";
import { blockSchema, componentDef, emptyBlock, localizeBlock } from "./blocks";

const NEWSLETTER = "newsletter";
const FIELD_KEYS = ["title", "text", "buttonLabel", "successText", "errorText", "tooManyText"];

const filled = () =>
  Object.fromEntries(FIELD_KEYS.map((key) => [key, { pt: "Texto", en: "Text", es: "Texto" }]));

describe("newsletter block", () => {
  it("is registered with the expected fields and no consent field", () => {
    const keys = componentDef(NEWSLETTER)?.fields.map((field) => field.key);
    expect(keys).toEqual(FIELD_KEYS);
  });

  it("starts empty in every language", () => {
    const content = emptyBlock(NEWSLETTER);
    expect(Object.keys(content)).toEqual(FIELD_KEYS);
    expect(blockSchema(NEWSLETTER)?.safeParse(content).success).toBe(false);
  });

  it("accepts complete content and localizes it", () => {
    const schema = blockSchema(NEWSLETTER);
    expect(schema?.safeParse(filled()).success).toBe(true);
    expect(localizeBlock(NEWSLETTER, filled(), "en")["title"]).toBe("Text");
  });

  it("rejects a missing pt text", () => {
    const content = { ...filled(), title: { pt: "", en: "Text", es: "Texto" } };
    expect(blockSchema(NEWSLETTER)?.safeParse(content).success).toBe(false);
  });
});
