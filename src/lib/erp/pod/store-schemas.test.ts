import { describe, expect, it } from "vitest";
import {
  storeAckImageInput,
  storeCreateInput,
  storeReasonInput,
  storeTemplateInput,
  storeVersionInput,
} from "@/lib/erp/pod/store-schemas";

const UUID_A = "11111111-1111-4111-8111-111111111111";
const UUID_B = "22222222-2222-4222-8222-222222222222";
const UUID_C = "33333333-3333-4333-8333-333333333333";

const create = (overrides: Record<string, unknown> = {}) => ({
  productId: UUID_A,
  templateId: "0e265d8a-e9a1-474f-8fa1-17a68a12803b",
  mapping: [{ variantId: UUID_B, templateVariantId: "tv-1" }],
  imageVersionId: UUID_C,
  ...overrides,
});

describe("store schemas", () => {
  it("accepts a valid create input", () => {
    expect(storeCreateInput.safeParse(create()).success).toBe(true);
  });

  it("requires the image version and rejects non-uuid values", () => {
    expect(storeCreateInput.safeParse(create({ imageVersionId: undefined })).success).toBe(false);
    expect(storeCreateInput.safeParse(create({ imageVersionId: "x" })).success).toBe(false);
  });

  it("never accepts title, description, file url or store id as create input keys", () => {
    const parsed = storeCreateInput.parse(
      create({ title: "x", description: "y", fileUrl: "https://a", storeId: "s", price: 1 }),
    );
    expect(Object.keys(parsed).sort()).toEqual([
      "imageVersionId",
      "mapping",
      "productId",
      "templateId",
    ]);
  });

  it("rejects template ids with path characters", () => {
    expect(storeTemplateInput.safeParse({ templateId: "../x" }).success).toBe(false);
    expect(storeTemplateInput.safeParse({ templateId: "a b" }).success).toBe(false);
    expect(storeTemplateInput.safeParse({ templateId: "a".repeat(101) }).success).toBe(false);
    expect(storeTemplateInput.safeParse({ templateId: "abc-DEF_1" }).success).toBe(true);
  });

  it("rejects empty, oversized and duplicate mappings", () => {
    expect(storeCreateInput.safeParse(create({ mapping: [] })).success).toBe(false);
    expect(
      storeCreateInput.safeParse(
        create({
          mapping: [
            { variantId: UUID_B, templateVariantId: "tv-1" },
            { variantId: UUID_B, templateVariantId: "tv-2" },
          ],
        }),
      ).success,
    ).toBe(false);
    expect(
      storeCreateInput.safeParse(
        create({
          mapping: [
            { variantId: UUID_B, templateVariantId: "tv-1" },
            { variantId: UUID_C, templateVariantId: "tv-1" },
          ],
        }),
      ).success,
    ).toBe(false);
  });

  it("validates versions and reasons", () => {
    expect(storeVersionInput.safeParse({ id: UUID_A, version: 0 }).success).toBe(false);
    expect(storeVersionInput.safeParse({ id: UUID_A, version: 1.5 }).success).toBe(false);
    expect(storeVersionInput.safeParse({ id: UUID_A, version: 2 }).success).toBe(true);
    expect(storeReasonInput.safeParse({ id: UUID_A, version: 1, reason: "ab" }).success).toBe(
      false,
    );
    expect(
      storeReasonInput.safeParse({ id: UUID_A, version: 1, reason: "a".repeat(301) }).success,
    ).toBe(false);
    expect(storeReasonInput.safeParse({ id: UUID_A, version: 1 }).success).toBe(true);
    expect(storeReasonInput.parse({ id: UUID_A, version: 1, reason: "  motivo  " }).reason).toBe(
      "motivo",
    );
  });

  it("requires a reason and image to acknowledge an image", () => {
    expect(
      storeAckImageInput.safeParse({ id: UUID_A, version: 1, imageVersionId: UUID_B }).success,
    ).toBe(false);
    expect(
      storeAckImageInput.safeParse({
        id: UUID_A,
        version: 1,
        imageVersionId: UUID_B,
        reason: "feito na Gelato",
      }).success,
    ).toBe(true);
  });
});
