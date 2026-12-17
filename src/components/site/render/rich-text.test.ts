import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { RichDoc, RichNode } from "@/lib/shared/content/richtext";
import { RichTextView } from "./rich-text";

const ID = "11111111-1111-4111-8111-111111111111";

const paragraph = (text: string): RichNode => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});

const imageText = (side: string): RichNode => ({
  type: "imageText",
  attrs: { versionId: ID, alt: "", side },
  content: [paragraph("Texto")],
});

const doc = (...content: RichNode[]): RichDoc => ({ type: "doc", content });

const ctx = {
  resolve: () => null,
  pictureOf: (image: { versionId: string } | null | undefined) =>
    image ? `https://cdn.test/${image.versionId}.webp` : null,
};

describe("RichTextView", () => {
  it("renders imageText as two columns with the image order for right side", () => {
    const left = renderToStaticMarkup(
      createElement(RichTextView, { doc: doc(imageText("left")), ctx }),
    );
    const right = renderToStaticMarkup(
      createElement(RichTextView, { doc: doc(imageText("right")), ctx }),
    );
    expect(left).toContain("md:grid-cols-2");
    expect(left).toContain(`https://cdn.test/${ID}.webp`);
    expect(left).not.toContain("md:order-2");
    expect(right).toContain("md:order-2");
  });

  it("renders checklist variant only when requested", () => {
    const list: RichNode = {
      type: "bulletList",
      content: [{ type: "listItem", content: [paragraph("a")] }],
    };
    const plain = renderToStaticMarkup(createElement(RichTextView, { doc: doc(list), ctx }));
    const checked = renderToStaticMarkup(
      createElement(RichTextView, { doc: doc(list), ctx, checklist: true }),
    );
    expect(plain).toContain("list-disc");
    expect(checked).not.toContain("list-disc");
    expect(checked).toContain("list-none");
  });
});
