import { describe, expect, it } from "vitest";
import { altOf } from "@/components/site/shop/image-source";
import type { ShopImage } from "@/lib/site/shop/catalog-types";

const image = (alt: ShopImage["alt"]): ShopImage => ({
  url: "u",
  thumbUrl: "t",
  width: 1,
  height: 1,
  alt,
});

describe("altOf", () => {
  it("uses the alt of the request language", () => {
    expect(altOf(image({ pt: "gato", en: "cat", es: "gato es" }), "en", "Name")).toBe("cat");
  });

  it("falls back to the localized name before Portuguese alt", () => {
    expect(altOf(image({ pt: "gato", en: " ", es: "" }), "en", "Cat poster")).toBe("Cat poster");
  });

  it("uses Portuguese alt only when there is no name", () => {
    expect(altOf(image({ pt: "gato", en: "", es: "" }), "es", "")).toBe("gato");
  });

  it("returns empty only when nothing exists", () => {
    expect(altOf(image({ pt: "", en: "", es: "" }), "pt", " ")).toBe("");
  });
});
