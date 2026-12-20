import { describe, expect, it } from "vitest";
import { SEO_DESCRIPTION_MAX, SEO_TITLE_MAX, SEO_TITLE_SUFFIX } from "@/lib/shared/seo-limits";
import { buildShopHead, type ShopSeo } from "@/lib/site/shop/seo";
import { shopTexts } from "@/lib/site/shop/shop-texts";
import {
  SEO_ELLIPSIS,
  clampAtWord,
  composeSeoDescription,
  composeSeoTitle,
  normalizeSeoText,
} from "@/lib/site/shop/seo-text";

const length = (text: string): number => Array.from(text).length;
const NAME_BUDGET = SEO_TITLE_MAX - length(SEO_TITLE_SUFFIX);
const word = (size: number): string => "a".repeat(size);

describe("limits", () => {
  it("uses the shared limits and the pipe suffix", () => {
    expect(SEO_TITLE_MAX).toBe(60);
    expect(SEO_DESCRIPTION_MAX).toBe(155);
    expect(SEO_TITLE_SUFFIX).toBe(" | Memoria Print");
  });
});

describe("normalizeSeoText", () => {
  it("collapses whitespace and handles empty values", () => {
    expect(normalizeSeoText("  a \n\t b  ")).toBe("a b");
    expect(normalizeSeoText(null)).toBe("");
    expect(normalizeSeoText(undefined)).toBe("");
  });
});

describe("clampAtWord", () => {
  it("keeps text at the exact limit", () => {
    const text = word(10);
    expect(clampAtWord(text, 10)).toBe(text);
  });

  it("clamps one symbol over the limit and adds the ellipsis within the limit", () => {
    const result = clampAtWord(`${word(5)} ${word(5)}`, 10);
    expect(result).toBe(`${word(5)}${SEO_ELLIPSIS}`);
    expect(length(result)).toBeLessThanOrEqual(10);
  });

  it("cuts at the last word boundary", () => {
    expect(clampAtWord("um dois tres quatro", 12)).toBe(`um dois${SEO_ELLIPSIS}`);
  });

  it("keeps a word that ends right before the ellipsis slot", () => {
    expect(clampAtWord("abcd efghij", 5)).toBe(`abcd${SEO_ELLIPSIS}`);
  });

  it("drops trailing punctuation before the ellipsis", () => {
    expect(clampAtWord("um dois, tres quatro", 11)).toBe(`um dois${SEO_ELLIPSIS}`);
  });

  it("hard cuts a single very long word", () => {
    const result = clampAtWord(word(200), 20);
    expect(result).toBe(`${word(19)}${SEO_ELLIPSIS}`);
    expect(length(result)).toBe(20);
  });

  it("counts accented and astral symbols as one", () => {
    const text = "memórias açúcar ção ñandú 🎨🎨🎨🎨🎨🎨";
    const result = clampAtWord(text, 20);
    expect(length(result)).toBeLessThanOrEqual(20);
    expect(result.endsWith(SEO_ELLIPSIS)).toBe(true);
    expect(clampAtWord("🎨🎨🎨🎨🎨🎨", 4)).toBe(`🎨🎨🎨${SEO_ELLIPSIS}`);
  });

  it("returns empty for empty input or no room", () => {
    expect(clampAtWord("", 10)).toBe("");
    expect(clampAtWord(null, 10)).toBe("");
    expect(clampAtWord("abc def", 0)).toBe("");
  });
});

describe("composeSeoTitle", () => {
  it("appends the suffix to a short name", () => {
    expect(composeSeoTitle("Praia")).toBe("Praia | Memoria Print");
  });

  it("is null for an empty name", () => {
    expect(composeSeoTitle("")).toBeNull();
    expect(composeSeoTitle("   ")).toBeNull();
    expect(composeSeoTitle(null)).toBeNull();
  });

  it("keeps a name that fills the budget exactly", () => {
    const title = composeSeoTitle(word(NAME_BUDGET));
    expect(title).toBe(`${word(NAME_BUDGET)}${SEO_TITLE_SUFFIX}`);
    expect(length(title ?? "")).toBe(SEO_TITLE_MAX);
  });

  it("shrinks the name, never the suffix, one symbol over", () => {
    const title = composeSeoTitle(`${word(NAME_BUDGET - 1)} ${word(2)}`) ?? "";
    expect(title.endsWith(SEO_TITLE_SUFFIX)).toBe(true);
    expect(length(title)).toBeLessThanOrEqual(SEO_TITLE_MAX);
    expect(title).toContain(SEO_ELLIPSIS);
  });

  it("clamps long names at a word boundary with the suffix preserved", () => {
    const title =
      composeSeoTitle("Pelas ruas do Porto: coleção de arte mural nascida de memórias") ?? "";
    expect(title.endsWith(`${SEO_ELLIPSIS}${SEO_TITLE_SUFFIX}`)).toBe(true);
    expect(length(title)).toBeLessThanOrEqual(SEO_TITLE_MAX);
    expect(title).toBe(
      `Pelas ruas do Porto: coleção de arte mural${SEO_ELLIPSIS}${SEO_TITLE_SUFFIX}`,
    );
  });

  it("clamps a single very long word", () => {
    const title = composeSeoTitle(word(300)) ?? "";
    expect(length(title)).toBe(SEO_TITLE_MAX);
    expect(title.endsWith(SEO_TITLE_SUFFIX)).toBe(true);
  });

  it("counts accents as one symbol", () => {
    const name = "é".repeat(NAME_BUDGET);
    expect(composeSeoTitle(name)).toBe(`${name}${SEO_TITLE_SUFFIX}`);
  });
});

describe("composeSeoDescription", () => {
  it("keeps text at the limit and clamps one over", () => {
    const exact = word(SEO_DESCRIPTION_MAX);
    expect(composeSeoDescription(exact)).toBe(exact);
    const over = `${word(SEO_DESCRIPTION_MAX - 2)} ${word(5)}`;
    const result = composeSeoDescription(over) ?? "";
    expect(length(result)).toBeLessThanOrEqual(SEO_DESCRIPTION_MAX);
    expect(result.endsWith(SEO_ELLIPSIS)).toBe(true);
  });

  it("clamps a roughly 300 character description", () => {
    const long = Array.from({ length: 40 }, () => "palavra").join(" ");
    const result = composeSeoDescription(long) ?? "";
    expect(long.length).toBeGreaterThan(250);
    expect(length(result)).toBeLessThanOrEqual(SEO_DESCRIPTION_MAX);
    expect(result.endsWith(`palavra${SEO_ELLIPSIS}`)).toBe(true);
  });

  it("falls back when the text is empty and clamps the fallback", () => {
    expect(composeSeoDescription("  ", "Alternativa")).toBe("Alternativa");
    expect(composeSeoDescription(null, word(400))?.length).toBeLessThanOrEqual(SEO_DESCRIPTION_MAX);
  });

  it("is null when nothing is available", () => {
    expect(composeSeoDescription("", "")).toBeNull();
    expect(composeSeoDescription(null)).toBeNull();
  });
});

describe("buildShopHead lengths per language", () => {
  const seo = (overrides: Partial<ShopSeo>): ShopSeo => ({
    canonical: "https://example.test/pt/print/x",
    alternates: [],
    title: null,
    description: null,
    jsonLd: null,
    noindex: false,
    image: null,
    ogType: null,
    language: null,
    ...overrides,
  });
  const content = (head: ReturnType<typeof buildShopHead>, key: string): string | undefined =>
    head.meta.find((item) => item["name"] === key)?.["content"];

  it.each(["pt", "en", "es"] as const)("clamps title and description for %s", (language) => {
    const head = buildShopHead(
      seo({ language, title: word(100), description: `${word(20)} `.repeat(30) }),
      { title: "T", description: "D" },
    );
    const title = head.meta[0]?.["title"] ?? "";
    expect(length(title)).toBeLessThanOrEqual(SEO_TITLE_MAX);
    expect(title.endsWith(SEO_TITLE_SUFFIX)).toBe(true);
    expect(length(content(head, "description") ?? "")).toBeLessThanOrEqual(SEO_DESCRIPTION_MAX);
    const og = head.meta.find((item) => item["property"] === "og:title")?.["content"];
    expect(og).toBe(title);
  });

  it("uses the fallbacks when fields are empty", () => {
    const head = buildShopHead(seo({ title: "  ", description: "" }), {
      title: "Prints | Memoria Print",
      description: "Descrição",
    });
    expect(head.meta[0]).toEqual({ title: "Prints | Memoria Print" });
    expect(content(head, "description")).toBe("Descrição");
  });

  it("clamps an over-long fallback", () => {
    const head = buildShopHead(undefined, { title: word(90), description: word(400) });
    expect(length(head.meta[0]?.["title"] ?? "")).toBeLessThanOrEqual(SEO_TITLE_MAX);
    expect(length(content(head, "description") ?? "")).toBeLessThanOrEqual(SEO_DESCRIPTION_MAX);
  });
});

describe("poster descriptor", () => {
  const SAMPLE = "Praia Azul";

  it("builds the title as name, descriptor and suffix per language", () => {
    expect(composeSeoTitle(SAMPLE, null, shopTexts.pt.product.seoPosterDescriptor)).toBe(
      "Praia Azul: póster | Memoria Print",
    );
    expect(composeSeoTitle(SAMPLE, null, shopTexts.en.product.seoPosterDescriptor)).toBe(
      "Praia Azul: poster | Memoria Print",
    );
    expect(composeSeoTitle(SAMPLE, null, shopTexts.es.product.seoPosterDescriptor)).toBe(
      "Praia Azul: póster | Memoria Print",
    );
  });

  it("shrinks the name, never the descriptor or suffix", () => {
    const title = composeSeoTitle(word(200), null, "póster") ?? "";
    expect(title.endsWith(`${SEO_ELLIPSIS}: póster${SEO_TITLE_SUFFIX}`)).toBe(true);
    expect(length(title)).toBeLessThanOrEqual(SEO_TITLE_MAX);
  });

  it("prefixes the description with the lead and keeps the limit", () => {
    expect(composeSeoDescription("Uma praia.", null, null, "Póster")).toBe("Póster: Uma praia.");
    const result = composeSeoDescription(word(400), null, null, "Póster") ?? "";
    expect(result.startsWith("Póster: ")).toBe(true);
    expect(length(result)).toBeLessThanOrEqual(SEO_DESCRIPTION_MAX);
  });

  it("applies the lead to the fallback", () => {
    expect(composeSeoDescription("", "Praia. Print.", null, "Poster")).toBe(
      "Poster: Praia. Print.",
    );
  });
});
