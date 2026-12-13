import { describe, expect, it } from "vitest";
import { resolveLink, type LinkContext } from "./link";

const PRODUCT = "33333333-3333-4333-8333-333333333333";

const ctx = (productSlugs: LinkContext["productSlugs"]): LinkContext => ({
  pages: {},
  collections: {},
  productSlugs,
  catalogPageId: null,
  homePageId: null,
  whatsapp: "",
  email: "",
  languageInUrl: true,
  defaultLanguage: "pt",
});

const product = { kind: "product", productId: PRODUCT } as const;

describe("resolveLink product", () => {
  it("uses the slug of the requested language", () => {
    const context = ctx({ [PRODUCT]: { pt: "mar-azul", en: "blue-sea" } });
    expect(resolveLink(product, context, "en")?.href).toBe("/en/print/blue-sea");
    expect(resolveLink(product, context, "pt")?.href).toBe("/pt/print/mar-azul");
  });

  it("falls back to the pt slug, then to the uuid", () => {
    expect(resolveLink(product, ctx({ [PRODUCT]: { pt: "mar-azul" } }), "es")?.href).toBe(
      "/es/print/mar-azul",
    );
    expect(resolveLink(product, ctx({}), "pt")?.href).toBe(`/pt/print/${PRODUCT}`);
  });

  it("returns null without a product id", () => {
    expect(resolveLink({ kind: "product", productId: "" }, ctx({}), "pt")).toBeNull();
  });
});
