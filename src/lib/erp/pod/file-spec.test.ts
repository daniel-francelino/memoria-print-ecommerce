import { describe, expect, it } from "vitest";
import {
  checkPrintFile,
  normalizePrintSpec,
  PRINT_REJECT_REASONS,
  requiredPrintSize,
} from "./file-spec";

const spec = normalizePrintSpec({ width_px: 1000, height_px: 1500, bleed_px: 50 });

describe("normalizePrintSpec", () => {
  it("fills defaults and sorts formats", () => {
    expect(spec).toEqual({
      widthPx: 1000,
      heightPx: 1500,
      bleedPx: 50,
      orientation: "any",
      formats: ["image/jpeg", "image/png"],
    });
    expect(
      normalizePrintSpec({
        width_px: 1,
        height_px: 1,
        formats: ["image/png", "image/jpeg", "image/png"],
      }).formats,
    ).toEqual(["image/jpeg", "image/png"]);
  });

  it("marks invalid values as null", () => {
    const bad = normalizePrintSpec({
      width_px: "1000",
      height_px: 10.5,
      bleed_px: -1,
      orientation: "diagonal",
      formats: ["image/gif"],
    });
    expect(bad).toEqual({
      widthPx: null,
      heightPx: null,
      bleedPx: null,
      orientation: null,
      formats: null,
    });
    expect(normalizePrintSpec(null).widthPx).toBeNull();
    expect(normalizePrintSpec([]).heightPx).toBeNull();
  });
});

describe("TS mirror versus SQL", () => {
  it("sees 10.0 and 1e3 as integers, while SQL refuses the 10.0 text (SQL is authoritative)", () => {
    expect(normalizePrintSpec({ width_px: 10.0, height_px: 1e3 })).toMatchObject({
      widthPx: 10,
      heightPx: 1000,
    });
  });

  it("knows the reasons recorded by the reject function", () => {
    expect(PRINT_REJECT_REASONS).toEqual(expect.arrayContaining(["unreadable", "too_large"]));
  });
});

describe("requiredPrintSize", () => {
  it("adds the bleed on both sides", () => {
    expect(requiredPrintSize(spec)).toEqual({ width: 1100, height: 1600 });
    expect(requiredPrintSize(normalizePrintSpec({}))).toBeNull();
  });
});

describe("checkPrintFile", () => {
  it("accepts the exact required size", () => {
    expect(checkPrintFile(spec, { mime: "image/png", width: 1100, height: 1600 })).toEqual({
      ok: true,
    });
  });

  it("refuses a small original with the reason and the required size", () => {
    expect(checkPrintFile(spec, { mime: "image/png", width: 1099, height: 1600 })).toEqual({
      ok: false,
      reason: "width_below_min",
      requiredWidth: 1100,
      requiredHeight: 1600,
    });
    expect(checkPrintFile(spec, { mime: "image/png", width: 1100, height: 1599 })).toMatchObject({
      ok: false,
      reason: "height_below_min",
    });
  });

  it("refuses a format outside the spec", () => {
    expect(checkPrintFile(spec, { mime: "image/webp", width: 5000, height: 5000 })).toMatchObject({
      ok: false,
      reason: "format_not_allowed",
    });
  });

  it("refuses an incomplete spec", () => {
    expect(
      checkPrintFile(normalizePrintSpec({}), { mime: "image/png", width: 9999, height: 9999 }),
    ).toMatchObject({ ok: false, reason: "spec_incomplete", requiredWidth: null });
  });

  it("checks orientation", () => {
    const portrait = normalizePrintSpec({ width_px: 10, height_px: 10, orientation: "portrait" });
    expect(checkPrintFile(portrait, { mime: "image/png", width: 20, height: 10 })).toMatchObject({
      ok: false,
      reason: "orientation_mismatch",
    });
    expect(checkPrintFile(portrait, { mime: "image/png", width: 10, height: 10 })).toMatchObject({
      reason: "orientation_mismatch",
    });
    expect(checkPrintFile(portrait, { mime: "image/png", width: 10, height: 20 })).toEqual({
      ok: true,
    });
    const square = normalizePrintSpec({ width_px: 10, height_px: 10, orientation: "square" });
    expect(checkPrintFile(square, { mime: "image/png", width: 10, height: 11 })).toMatchObject({
      reason: "orientation_mismatch",
    });
  });

  it("waits when the dimensions are unknown", () => {
    expect(checkPrintFile(spec, { mime: "image/png", width: null, height: null })).toEqual({
      ok: true,
    });
  });
});
