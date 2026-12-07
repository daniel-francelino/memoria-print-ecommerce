import { describe, expect, it } from "vitest";
import {
  POD_MAPPING_CATALOG_UID,
  POD_MAPPING_FORMAT_FILTER,
  mapVariantOptions,
} from "@/lib/erp/pod/option-mapping";

const options = (size: string, paper = "Papel Couché Fosco", weight = "250g") => [
  { attribute: "Tamanho", option: size },
  { attribute: "Papel", option: paper },
  { attribute: "Gramatura", option: weight },
];

describe("mapVariantOptions", () => {
  it("builds the format filter and size from the size option", () => {
    const result = mapVariantOptions(options("A4 (21x29,7cm)"));
    expect(result).toMatchObject({
      ok: true,
      catalogUid: POD_MAPPING_CATALOG_UID,
      attributeFilters: { [POD_MAPPING_FORMAT_FILTER]: ["A4"] },
      size: { widthMm: 210, heightMm: 297 },
    });
    expect(mapVariantOptions(options("A5 (14,8x21cm)"))).toMatchObject({
      attributeFilters: { PaperFormat: ["A5"] },
      size: { widthMm: 148, heightMm: 210 },
    });
  });

  it("never sets paper type, coating or colour while the paper value is unconfirmed", () => {
    const result = mapVariantOptions(options("A4 (21x29,7cm)"));
    expect(result.ok && Object.keys(result.attributeFilters)).toEqual(["PaperFormat"]);
    expect(result.ok && result.unmapped).toEqual(["Papel Couché Fosco 250g"]);
  });

  it("matches attribute names without accents or case", () => {
    const result = mapVariantOptions([{ attribute: "tamanho", option: "a4" }]);
    expect(result.ok).toBe(true);
  });

  it("reports a missing or unmapped size", () => {
    expect(mapVariantOptions([{ attribute: "Papel", option: "x" }])).toEqual({
      ok: false,
      reason: "no_size",
    });
    expect(mapVariantOptions(options("20x20cm"))).toEqual({ ok: false, reason: "size_not_mapped" });
  });
});
