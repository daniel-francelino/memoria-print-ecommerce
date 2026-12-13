import { describe, expect, it } from "vitest";
import {
  ImageCandidateStatus,
  ImageIssueCode,
  STORE_PRINT_DPI,
  evaluateImageCandidate,
  isSelectableCandidate,
  requiredPx,
  type ImageCandidateInput,
} from "@/lib/erp/pod/store-image-candidates";

const AREA = { widthMm: 218, heightMm: 308.29 };

const candidate = (overrides: Partial<ImageCandidateInput> = {}): ImageCandidateInput => ({
  versionId: "v1",
  mime: "image/jpeg",
  widthPx: 2575,
  heightPx: 3642,
  belongsToProduct: true,
  ...overrides,
});

const codes = (input: ImageCandidateInput, area = AREA, dpi?: number) =>
  evaluateImageCandidate(input, area, dpi).issues.map((item) => item.code);

describe("requiredPx", () => {
  it("derives the A4 template size with bleed at 300 DPI", () => {
    expect(STORE_PRINT_DPI).toBe(300);
    expect(requiredPx(AREA)).toEqual({ width: 2575, height: 3642 });
  });

  it("rounds up and rejects invalid areas", () => {
    expect(requiredPx({ widthMm: 25.4, heightMm: 25.5 })).toEqual({ width: 300, height: 302 });
    expect(requiredPx({ widthMm: 0, heightMm: 10 })).toBeNull();
    expect(requiredPx({ widthMm: 10, heightMm: 10 }, 0)).toBeNull();
  });
});

describe("evaluateImageCandidate", () => {
  it("passes an exact-size jpeg", () => {
    const result = evaluateImageCandidate(candidate(), AREA);
    expect(result.status).toBe(ImageCandidateStatus.Pass);
    expect(result.required).toEqual({ width: 2575, height: 3642 });
    expect(isSelectableCandidate(result)).toBe(true);
  });

  it("fails below the required size with required and actual px", () => {
    const result = evaluateImageCandidate(candidate({ widthPx: 1800, heightPx: 2546 }), AREA);
    expect(result.status).toBe(ImageCandidateStatus.Fail);
    expect(result.issues).toContainEqual({
      code: ImageIssueCode.WidthBelow,
      severity: "blocker",
      requiredPx: 2575,
      actualPx: 1800,
    });
    expect(result.issues.map((item) => item.code)).toContain(ImageIssueCode.HeightBelow);
    expect(isSelectableCandidate(result)).toBe(false);
  });

  it("fails webp and other formats", () => {
    expect(codes(candidate({ mime: "image/webp" }))).toContain(ImageIssueCode.Format);
    expect(codes(candidate({ mime: "application/pdf" }))).toContain(ImageIssueCode.Format);
  });

  it("fails when dimensions are missing", () => {
    expect(codes(candidate({ widthPx: null }))).toEqual([ImageIssueCode.DimensionsMissing]);
  });

  it("fails an image outside the product", () => {
    expect(codes(candidate({ belongsToProduct: false }))).toContain(ImageIssueCode.NotInProduct);
  });

  it("fails an invalid area", () => {
    expect(codes(candidate(), { widthMm: 0, heightMm: 10 })).toContain(ImageIssueCode.AreaInvalid);
  });

  it("warns on orientation and swaps the required size", () => {
    const result = evaluateImageCandidate(candidate({ widthPx: 3642, heightPx: 2575 }), AREA);
    expect(result.status).toBe(ImageCandidateStatus.Warn);
    expect(result.required).toEqual({ width: 3642, height: 2575 });
    expect(result.issues.map((item) => item.code)).toEqual([ImageIssueCode.Orientation]);
  });

  it("warns on aspect mismatch above tolerance only", () => {
    expect(codes(candidate({ widthPx: 2575, heightPx: 4200 }))).toEqual([ImageIssueCode.Aspect]);
    expect(codes(candidate({ widthPx: 2600, heightPx: 3680 }))).toEqual([]);
  });

  it("re-evaluates with another dpi", () => {
    expect(evaluateImageCandidate(candidate(), AREA, 150).status).toBe(ImageCandidateStatus.Pass);
    expect(evaluateImageCandidate(candidate(), AREA, 600).status).toBe(ImageCandidateStatus.Fail);
  });

  it("evaluates a mix of candidates independently", () => {
    const statuses = [
      candidate({ versionId: "a" }),
      candidate({ versionId: "b", mime: "image/webp" }),
      candidate({ versionId: "c", widthPx: 3642, heightPx: 2575 }),
    ].map((item) => evaluateImageCandidate(item, AREA).status);
    expect(statuses).toEqual(["pass", "fail", "warn"]);
  });
});
