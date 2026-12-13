import { describe, expect, it } from "vitest";
import { variantShortLabel } from "@/lib/site/shop/variant-short-label";

describe("variantShortLabel", () => {
  it("keeps only the size option", () => {
    expect(
      variantShortLabel([
        { attribute: "Papel", option: "Premium Matte Paper" },
        { attribute: "Tamanho", option: "A4 (21x29,7cm)" },
        { attribute: "Gramagem", option: "200g" },
      ]),
    ).toBe("A4 (21x29,7cm)");
  });

  it("falls back to every option when no size exists", () => {
    expect(
      variantShortLabel([
        { attribute: "Papel", option: "Matte" },
        { attribute: "Gramagem", option: "200g" },
      ]),
    ).toBe("Matte · 200g");
  });

  it("returns an empty label without options", () => {
    expect(variantShortLabel([])).toBe("");
  });
});
