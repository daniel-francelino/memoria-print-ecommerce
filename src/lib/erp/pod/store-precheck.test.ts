import { describe, expect, it } from "vitest";
import {
  STORE_TITLE_MAX,
  StoreIssueCode,
  paperMatchesTemplate,
  runStorePrecheck,
  type StorePrecheckInput,
  type StorePrecheckVariant,
} from "@/lib/erp/pod/store-precheck";
import { STORE_DESCRIPTION_MAX } from "@/lib/erp/pod/store-description";
import { evaluateImageCandidate } from "@/lib/erp/pod/store-image-candidates";

const AREA = { widthMm: 218, heightMm: 308.29 };
const goodImage = evaluateImageCandidate(
  { versionId: "v", mime: "image/png", widthPx: 2575, heightPx: 3642, belongsToProduct: true },
  AREA,
);

const variant = (overrides: Partial<StorePrecheckVariant> = {}): StorePrecheckVariant => ({
  variantId: "var-1",
  supplyExternal: true,
  mapped: true,
  placeholderCount: 1,
  paperFilters: { PaperFormat: ["A4"], PaperType: ["uncoated-200"] },
  templateAttributes: { PaperFormat: "A4", PaperType: "uncoated-200" },
  linkConflict: false,
  ...overrides,
});

const input = (overrides: Partial<StorePrecheckInput> = {}): StorePrecheckInput => ({
  title: "Print",
  description: "Text",
  productImageCount: 3,
  imageEvaluation: goodImage,
  templateReadable: true,
  alreadyCreated: false,
  variants: [variant()],
  ...overrides,
});

const codes = (value: StorePrecheckInput) => runStorePrecheck(value).issues.map((i) => i.code);

describe("runStorePrecheck", () => {
  it("passes a complete input", () => {
    expect(runStorePrecheck(input())).toMatchObject({ ok: true, issues: [] });
  });

  it("treats an empty description as a warning only", () => {
    const result = runStorePrecheck(input({ description: " " }));
    expect(result.ok).toBe(true);
    expect(result.warnings.map((i) => i.code)).toEqual([StoreIssueCode.DescriptionEmpty]);
  });

  it("blocks too long description and title problems", () => {
    expect(codes(input({ description: "a".repeat(STORE_DESCRIPTION_MAX + 1) }))).toContain(
      StoreIssueCode.DescriptionTooLong,
    );
    expect(codes(input({ title: " " }))).toContain(StoreIssueCode.NoTitle);
    expect(codes(input({ title: "a".repeat(STORE_TITLE_MAX + 1) }))).toContain(
      StoreIssueCode.TitleTooLong,
    );
  });

  it("blocks missing, unselected and failing images", () => {
    expect(codes(input({ productImageCount: 0, imageEvaluation: null }))).toContain(
      StoreIssueCode.NoImage,
    );
    expect(codes(input({ imageEvaluation: null }))).toContain(StoreIssueCode.ImageNotSelected);
    const webp = evaluateImageCandidate(
      { versionId: "v", mime: "image/webp", widthPx: 2575, heightPx: 3642, belongsToProduct: true },
      AREA,
    );
    const result = runStorePrecheck(input({ imageEvaluation: webp }));
    expect(result.ok).toBe(false);
    expect(result.blockers[0]?.code).toBe(StoreIssueCode.ImageInvalid);
    expect(result.blockers[0]?.imageIssues[0]?.code).toBe("image_format");
  });

  it("warns on image warnings without blocking", () => {
    const rotated = evaluateImageCandidate(
      { versionId: "v", mime: "image/png", widthPx: 3642, heightPx: 2575, belongsToProduct: true },
      AREA,
    );
    const result = runStorePrecheck(input({ imageEvaluation: rotated }));
    expect(result.ok).toBe(true);
    expect(result.warnings[0]?.code).toBe(StoreIssueCode.ImageWarning);
  });

  it("blocks unreadable template, existing store product and no variants", () => {
    expect(codes(input({ templateReadable: false }))).toContain(StoreIssueCode.TemplateUnreadable);
    expect(codes(input({ alreadyCreated: true }))).toContain(StoreIssueCode.AlreadyCreated);
    expect(codes(input({ variants: [] }))).toContain(StoreIssueCode.NoVariants);
  });

  it("reports per-variant blockers with the variant id", () => {
    const result = runStorePrecheck(
      input({
        variants: [
          variant({ variantId: "a", supplyExternal: false }),
          variant({ variantId: "b", mapped: false }),
          variant({ variantId: "c", placeholderCount: 0 }),
          variant({ variantId: "d", placeholderCount: 2 }),
          variant({ variantId: "e", linkConflict: true }),
        ],
      }),
    );
    expect(result.blockers.map((i) => [i.code, i.variantId])).toEqual([
      [StoreIssueCode.VariantNotExternal, "a"],
      [StoreIssueCode.VariantUnmapped, "b"],
      [StoreIssueCode.PlaceholderMissing, "c"],
      [StoreIssueCode.PlaceholderMultiple, "d"],
      [StoreIssueCode.LinkConflict, "e"],
    ]);
  });

  it("blocks paper mismatch, including unmapped paper (null filters)", () => {
    expect(
      codes(input({ variants: [variant({ templateAttributes: { PaperFormat: "A5" } })] })),
    ).toContain(StoreIssueCode.PaperMismatch);
    expect(codes(input({ variants: [variant({ paperFilters: null })] }))).toContain(
      StoreIssueCode.PaperMismatch,
    );
  });
});

describe("paperMatchesTemplate", () => {
  it("compares case-insensitively and supports list attributes", () => {
    expect(paperMatchesTemplate({ PaperFormat: ["a4"] }, { PaperFormat: ["A4", "A3"] })).toBe(true);
    expect(paperMatchesTemplate({ PaperFormat: ["A4"] }, {})).toBe(false);
    expect(paperMatchesTemplate({}, {})).toBe(true);
    expect(paperMatchesTemplate({}, null)).toBe(false);
  });
});
