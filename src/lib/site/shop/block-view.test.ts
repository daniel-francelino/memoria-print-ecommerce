import { describe, expect, it } from "vitest";
import type { JsonValue } from "@/lib/shared/content/types";
import { blockDoc, blockText, pictureLookup } from "@/lib/site/shop/block-view";

const VERSION = "11111111-1111-4111-8111-111111111111";

const doc = (text: string, src?: string): JsonValue => ({
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text }] },
    ...(src
      ? [
          {
            type: "imageText",
            attrs: { versionId: VERSION, src, side: "left", alt: "" },
            content: [{ type: "paragraph", content: [{ type: "text", text: "row" }] }],
          },
        ]
      : []),
  ],
});

describe("blockText", () => {
  it("uses the language and falls back to pt", () => {
    expect(blockText({ pt: "Ola", en: "Hi", es: "" }, "en")).toBe("Hi");
    expect(blockText({ pt: "Ola", en: "Hi", es: " " }, "es")).toBe("Ola");
    expect(blockText(null, "pt")).toBe("");
  });
});

describe("blockDoc", () => {
  it("reads the language doc and rejects invalid input", () => {
    const docs = { pt: doc("a"), en: doc("b"), es: { nope: true } as JsonValue };
    expect(blockDoc(docs, "en")?.content).toHaveLength(1);
    expect(blockDoc(docs, "es")).toBeNull();
    expect(blockDoc(null, "pt")).toBeNull();
  });
});

describe("pictureLookup", () => {
  it("maps version ids to resolved sources", () => {
    const parsed = blockDoc(
      { pt: doc("a", "https://cdn/x.jpg"), en: doc("a"), es: doc("a") },
      "pt",
    );
    const lookup = pictureLookup(parsed);
    expect(lookup({ versionId: VERSION })).toBe("https://cdn/x.jpg");
    expect(lookup({ versionId: "other" })).toBeNull();
    expect(lookup(null)).toBeNull();
  });
});
