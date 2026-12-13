import { describe, expect, it } from "vitest";
import { normalizePrintSpec } from "@/lib/erp/pod/file-spec";
import {
  PRINT_PREFILL_BLEED_PX,
  PRINT_PREFILL_DPI,
  PRINT_PREFILL_MAX_PX,
  applyProviderOrientation,
  mmToPx,
  orientationOf,
  proposePrintSpec,
} from "@/lib/erp/pod/file-spec-prefill";

describe("mmToPx", () => {
  it("uses 300 DPI by default and rounds to the nearest pixel", () => {
    expect(PRINT_PREFILL_DPI).toBe(300);
    expect(mmToPx(210)).toBe(2480);
    expect(mmToPx(297)).toBe(3508);
    expect(mmToPx(148)).toBe(1748);
    expect(mmToPx(25.4)).toBe(300);
    expect(mmToPx(25.4, 72)).toBe(72);
  });

  it("rejects non-positive, non-finite and out-of-limit sizes", () => {
    expect(mmToPx(0)).toBeNull();
    expect(mmToPx(-1)).toBeNull();
    expect(mmToPx(Number.NaN)).toBeNull();
    expect(mmToPx(1, 0)).toBeNull();
    expect(mmToPx(0.01)).toBeNull();
    expect(mmToPx(1_000_000)).toBeNull();
  });
});

describe("orientation", () => {
  it("derives the orientation from the sides", () => {
    expect(orientationOf(210, 297)).toBe("portrait");
    expect(orientationOf(297, 210)).toBe("landscape");
    expect(orientationOf(200, 200)).toBe("square");
  });

  it("swaps the sides to match the provider orientation", () => {
    const a4 = { widthMm: 210, heightMm: 297 };
    expect(applyProviderOrientation(a4, "hor")).toEqual({ widthMm: 297, heightMm: 210 });
    expect(applyProviderOrientation({ widthMm: 297, heightMm: 210 }, "ver")).toEqual(a4);
    expect(applyProviderOrientation(a4, "ver")).toEqual(a4);
    expect(applyProviderOrientation(a4, undefined)).toEqual(a4);
    expect(applyProviderOrientation(a4, "other")).toEqual(a4);
  });
});

describe("proposePrintSpec", () => {
  it("proposes the agreed A4 and A5 sizes", () => {
    expect(proposePrintSpec({ widthMm: 210, heightMm: 297 })).toEqual({
      widthPx: 2480,
      heightPx: 3508,
      orientation: "portrait",
      dpi: 300,
    });
    expect(proposePrintSpec({ widthMm: 148, heightMm: 210 })).toMatchObject({
      widthPx: 1748,
      heightPx: 2480,
    });
  });

  it("swaps width and height for a horizontal provider orientation", () => {
    expect(proposePrintSpec({ widthMm: 210, heightMm: 297 }, "hor")).toMatchObject({
      widthPx: 3508,
      heightPx: 2480,
      orientation: "landscape",
    });
  });

  it("returns null when a side cannot be converted", () => {
    expect(proposePrintSpec({ widthMm: 0, heightMm: 0 })).toBeNull();
    expect(proposePrintSpec({ widthMm: 210, heightMm: 1_000_000 })).toBeNull();
  });

  it("never proposes bleed and mirrors the stored spec limits", () => {
    expect(PRINT_PREFILL_BLEED_PX).toBe(0);
    const proposal = proposePrintSpec({ widthMm: 210, heightMm: 297 });
    const normalized = normalizePrintSpec({
      width_px: proposal?.widthPx,
      height_px: proposal?.heightPx,
      bleed_px: PRINT_PREFILL_BLEED_PX,
      orientation: proposal?.orientation,
      formats: ["image/jpeg", "image/png"],
    });
    expect(normalized).toMatchObject({ widthPx: 2480, heightPx: 3508, bleedPx: 0 });
    expect(normalizePrintSpec({ width_px: PRINT_PREFILL_MAX_PX + 1 }).widthPx).toBeNull();
    expect(normalizePrintSpec({ width_px: PRINT_PREFILL_MAX_PX }).widthPx).toBe(
      PRINT_PREFILL_MAX_PX,
    );
    expect(normalizePrintSpec({ width_px: 0 }).widthPx).toBeNull();
  });
});
