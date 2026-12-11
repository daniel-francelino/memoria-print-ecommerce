import { describe, expect, it } from "vitest";
import { EMAIL_ADDRESS, INSTAGRAM_URL } from "@/lib/shared/contact";
import { buildLlmsTxt } from "@/lib/shared/content/llms";

const BASE = "https://example.test";

describe("buildLlmsTxt", () => {
  const text = buildLlmsTxt(`${BASE}//`);

  it("starts with an H1 followed by a blockquote summary", () => {
    const lines = text.split("\n");
    expect(lines[0]).toBe("# Memoria Print");
    expect(lines[2]?.startsWith("> ")).toBe(true);
  });

  it("links home and collections in every language without double slashes", () => {
    for (const lang of ["pt", "en", "es"]) {
      expect(text).toContain(`(${BASE}/${lang})`);
    }
    expect(text).toContain(`(${BASE}/pt/colecao)`);
    expect(text).toContain(`(${BASE}/en/collection)`);
    expect(text).toContain(`(${BASE}/es/coleccion)`);
    expect(text).not.toContain(`${BASE}//`);
  });

  it("links the sitemap and the contacts", () => {
    expect(text).toContain(`(${BASE}/sitemap.xml)`);
    expect(text).toContain(`(mailto:${EMAIL_ADDRESS})`);
    expect(text).toContain(`(${INSTAGRAM_URL})`);
  });
});
