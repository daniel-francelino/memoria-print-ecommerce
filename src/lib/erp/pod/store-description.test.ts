import { describe, expect, it } from "vitest";
import {
  STORE_DESCRIPTION_MAX,
  descriptionToHtml,
  isDescriptionEmpty,
  isDescriptionTooLong,
} from "@/lib/erp/pod/store-description";

describe("descriptionToHtml", () => {
  it("wraps paragraphs split on blank lines", () => {
    expect(descriptionToHtml("one\n\ntwo\r\n\r\nthree")).toBe("<p>one</p><p>two</p><p>three</p>");
  });

  it("keeps single line breaks inside a paragraph", () => {
    expect(descriptionToHtml("a\nb")).toBe("<p>a<br>b</p>");
  });

  it("escapes html characters", () => {
    expect(descriptionToHtml(`<script>"x" & 'y'</script>`)).toBe(
      "<p>&lt;script&gt;&quot;x&quot; &amp; &#39;y&#39;&lt;/script&gt;</p>",
    );
  });

  it("returns an empty string for empty input", () => {
    expect(descriptionToHtml(null)).toBe("");
    expect(descriptionToHtml(undefined)).toBe("");
    expect(descriptionToHtml("  \n\n  ")).toBe("");
  });

  it("handles the maximum length", () => {
    const text = "a".repeat(STORE_DESCRIPTION_MAX);
    expect(descriptionToHtml(text)).toBe(`<p>${text}</p>`);
    expect(isDescriptionTooLong(text)).toBe(false);
    expect(isDescriptionTooLong(`${text}a`)).toBe(true);
  });
});

describe("isDescriptionEmpty", () => {
  it("treats blank text as empty", () => {
    expect(isDescriptionEmpty("")).toBe(true);
    expect(isDescriptionEmpty("  ")).toBe(true);
    expect(isDescriptionEmpty(null)).toBe(true);
    expect(isDescriptionEmpty("x")).toBe(false);
  });
});
