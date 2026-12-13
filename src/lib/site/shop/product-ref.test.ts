import { describe, expect, it } from "vitest";
import {
  ProductRefKind,
  ProductRefMatch,
  decideProductRef,
  isProductRefShape,
  productRefResultSchema,
} from "@/lib/site/shop/product-ref";

const ID = "33333333-3333-4333-8333-333333333333";
const result = (matched: ProductRefMatch, slug: string | null = "praia-azul") => ({
  id: slug ? ID : null,
  slug,
  matched,
});

describe("decideProductRef", () => {
  it("serves the current slug", () => {
    expect(decideProductRef("praia-azul", result(ProductRefMatch.Current))).toEqual({
      kind: ProductRefKind.Serve,
      id: ID,
      slug: "praia-azul",
    });
  });

  it("redirects a uuid to the slug", () => {
    expect(decideProductRef(ID, result(ProductRefMatch.Uuid))).toEqual({
      kind: ProductRefKind.Redirect,
      id: ID,
      slug: "praia-azul",
    });
  });

  it("redirects superseded and other-locale refs", () => {
    expect(decideProductRef("old", result(ProductRefMatch.Superseded)).kind).toBe(
      ProductRefKind.Redirect,
    );
    expect(decideProductRef("blue-beach", result(ProductRefMatch.OtherLocale)).kind).toBe(
      ProductRefKind.Redirect,
    );
  });

  it("redirects a current match that differs only by case", () => {
    expect(decideProductRef("Praia-Azul", result(ProductRefMatch.Current)).kind).toBe(
      ProductRefKind.Redirect,
    );
  });

  it("serves the pt fallback only when the ref equals the canonical slug", () => {
    expect(decideProductRef("praia-azul", result(ProductRefMatch.FallbackPt)).kind).toBe(
      ProductRefKind.Serve,
    );
  });

  it("redirects a pt fallback when the ref differs from the slug", () => {
    expect(decideProductRef("blue-beach", result(ProductRefMatch.FallbackPt))).toEqual({
      kind: ProductRefKind.Redirect,
      id: ID,
      slug: "praia-azul",
    });
    expect(decideProductRef("Praia-Azul", result(ProductRefMatch.FallbackPt)).kind).toBe(
      ProductRefKind.Redirect,
    );
  });

  it("never redirects to itself", () => {
    for (const matched of Object.values(ProductRefMatch)) {
      if (matched === ProductRefMatch.NotFound) continue;
      expect(decideProductRef("praia-azul", result(matched)).kind).toBe(ProductRefKind.Serve);
    }
  });

  it("returns not found for unknown or incomplete results", () => {
    expect(decideProductRef("x", result(ProductRefMatch.NotFound, null)).kind).toBe(
      ProductRefKind.NotFound,
    );
    expect(
      decideProductRef("x", { id: null, slug: null, matched: ProductRefMatch.Current }).kind,
    ).toBe(ProductRefKind.NotFound);
  });

  it("serves everything found when redirects are disabled", () => {
    expect(decideProductRef(ID, result(ProductRefMatch.Uuid), false)).toEqual({
      kind: ProductRefKind.Serve,
      id: ID,
      slug: "praia-azul",
    });
  });
});

describe("isProductRefShape", () => {
  it("accepts uuids and bounded slugs of any case", () => {
    expect(isProductRefShape(ID)).toBe(true);
    expect(isProductRefShape("praia-azul")).toBe(true);
    expect(isProductRefShape("Praia-Azul")).toBe(true);
  });

  it("rejects control characters, symbols, spaces and long refs", () => {
    expect(isProductRefShape("\u0000")).toBe(false);
    expect(isProductRefShape("a b")).toBe(false);
    expect(isProductRefShape("a/b")).toBe(false);
    expect(isProductRefShape("é")).toBe(false);
    expect(isProductRefShape("a".repeat(81))).toBe(false);
    expect(isProductRefShape("a".repeat(300))).toBe(false);
    expect(isProductRefShape("")).toBe(false);
  });
});

describe("productRefResultSchema", () => {
  it("accepts a not found payload with nulls", () => {
    expect(
      productRefResultSchema.safeParse({ id: null, slug: null, matched: "not_found" }).success,
    ).toBe(true);
  });

  it("rejects unknown match kinds", () => {
    expect(productRefResultSchema.safeParse({ id: ID, slug: "a", matched: "x" }).success).toBe(
      false,
    );
  });
});
