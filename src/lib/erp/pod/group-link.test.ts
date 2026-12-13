import { describe, expect, it, vi } from "vitest";
import {
  GroupLinkSkip,
  type GroupLinkSaver,
  POD_GROUP_LINK_DELAY_MS,
  POD_GROUP_LINK_MAX_VARIANTS,
  runGroupLink,
  type GroupLinkVariant,
} from "@/lib/erp/pod/group-link";
import { readSnapshot } from "@/lib/erp/pod/product-inspect";
import { PodError, PodErrorCode } from "@/lib/shared/pod/errors";
import { createFakePodProvider } from "@/lib/shared/pod/fake";
import type { PodProvider } from "@/lib/shared/pod/provider";
import type { PodProduct } from "@/lib/shared/pod/types";

const variant = (id: string, size: string, overrides: Partial<GroupLinkVariant> = {}) => ({
  variantId: id,
  sku: `SKU-${id}`,
  supply: "external",
  hasLink: false,
  options: [{ attribute: "Tamanho", option: size }],
  ...overrides,
});

const noSleep = async () => undefined;

const onlyOne = (uid: string): PodProvider => {
  const base = createFakePodProvider();
  return {
    ...base,
    searchProducts: async () => [{ productUid: uid, title: null, details: null } as PodProduct],
    getProduct: async () => base.getProduct("fake-poster-a5-matte"),
  };
};

describe("runGroupLink", () => {
  it("creates a draft link only for a single unambiguous candidate", async () => {
    const save = vi.fn<GroupLinkSaver>(async () => null);
    const summary = await runGroupLink({
      provider: createFakePodProvider(),
      variants: [variant("a5", "A5 (14,8x21cm)"), variant("a4", "A4 (21x29,7cm)")],
      save,
      sleep: noSleep,
    });
    expect(summary.linked.map((item) => item.productUid)).toEqual(["fake-poster-a5-matte"]);
    expect(summary.skipped).toEqual([
      expect.objectContaining({ variantId: "a4", reason: GroupLinkSkip.Ambiguous }),
    ]);
    expect(save).toHaveBeenCalledTimes(1);
    const call = save.mock.calls[0]?.[0];
    expect(call?.spec).toMatchObject({
      width_px: 1748,
      height_px: 2480,
      bleed_px: 0,
      orientation: "portrait",
      formats: ["image/jpeg", "image/png"],
    });
    expect(readSnapshot(call?.spec)).not.toBeNull();
  });

  it("skips a variant whose paper or weight is unmapped even with a single candidate", async () => {
    const save = vi.fn<GroupLinkSaver>(async () => null);
    const summary = await runGroupLink({
      provider: createFakePodProvider(),
      variants: [
        variant("a5", "A5 (14,8x21cm)", {
          options: [
            { attribute: "Tamanho", option: "A5 (14,8x21cm)" },
            { attribute: "Papel", option: "Papel Couché Fosco" },
            { attribute: "Gramatura", option: "250g" },
          ],
        }),
      ],
      save,
      sleep: noSleep,
    });
    expect(summary.skipped[0]?.reason).toBe(GroupLinkSkip.UnmappedOption);
    expect(save).not.toHaveBeenCalled();
  });

  it("skips a candidate whose real dimensions do not match the mapped size", async () => {
    const save = vi.fn<GroupLinkSaver>(async () => null);
    const base = createFakePodProvider();
    const provider: PodProvider = {
      ...onlyOne("fake-poster-a5-matte"),
      getProduct: async () => base.getProduct("fake-poster-50x70"),
    };
    const summary = await runGroupLink({
      provider,
      variants: [variant("a5", "A5 (14,8x21cm)")],
      save,
      sleep: noSleep,
    });
    expect(summary.skipped[0]?.reason).toBe(GroupLinkSkip.SizeMismatch);
    expect(save).not.toHaveBeenCalled();
  });

  it("never overwrites an existing link and never calls the provider for it", async () => {
    const searchProducts = vi.fn(async () => []);
    const save = vi.fn(async () => null);
    const summary = await runGroupLink({
      provider: { ...createFakePodProvider(), searchProducts },
      variants: [variant("x", "A5", { hasLink: true })],
      save,
      sleep: noSleep,
    });
    expect(summary.skipped[0]?.reason).toBe(GroupLinkSkip.HasLink);
    expect(searchProducts).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });

  it("skips non-external, unmapped and empty-candidate variants", async () => {
    const save = vi.fn(async () => null);
    const empty: PodProvider = { ...createFakePodProvider(), searchProducts: async () => [] };
    const summary = await runGroupLink({
      provider: empty,
      variants: [
        variant("n", "A5", { supply: "stock" }),
        variant("m", "20x20cm"),
        variant("e", "A5"),
      ],
      save,
      sleep: noSleep,
    });
    expect(summary.skipped.map((item) => item.reason)).toEqual([
      GroupLinkSkip.NotExternal,
      GroupLinkSkip.NoMapping,
      GroupLinkSkip.NoCandidate,
    ]);
    expect(save).not.toHaveBeenCalled();
  });

  it("reports save errors as failed without touching other variants", async () => {
    const save = vi.fn(async () => "version_conflict");
    const summary = await runGroupLink({
      provider: createFakePodProvider(),
      variants: [variant("a5", "A5")],
      save,
      sleep: noSleep,
    });
    expect(summary.failed).toEqual([
      expect.objectContaining({ variantId: "a5", message: "version_conflict" }),
    ]);
    expect(summary.linked).toEqual([]);
  });

  it("does not create an unvalidated link when the provider fails on validation", async () => {
    const base = onlyOne("fake-poster-a5-matte");
    const provider: PodProvider = {
      ...base,
      getProduct: async () => {
        throw new PodError(PodErrorCode.Unavailable, 503);
      },
    };
    const save = vi.fn(async () => null);
    const summary = await runGroupLink({
      provider,
      variants: [variant("a5", "A5")],
      save,
      sleep: noSleep,
    });
    expect(save).not.toHaveBeenCalled();
    expect(summary.failed).toHaveLength(1);
  });

  it("caps the variants per run and sleeps between provider calls", async () => {
    const sleep = vi.fn(async () => undefined);
    const save = vi.fn(async () => null);
    const total = POD_GROUP_LINK_MAX_VARIANTS + 3;
    const variants = Array.from({ length: total }, (_, index) => variant(`v${index}`, "A5"));
    const summary = await runGroupLink({
      provider: createFakePodProvider(),
      variants,
      save,
      sleep,
    });
    expect(summary.linked).toHaveLength(POD_GROUP_LINK_MAX_VARIANTS);
    expect(summary.skipped.filter((item) => item.reason === GroupLinkSkip.OverLimit)).toHaveLength(
      3,
    );
    expect(sleep).toHaveBeenCalledTimes(POD_GROUP_LINK_MAX_VARIANTS - 1);
    expect(sleep).toHaveBeenCalledWith(POD_GROUP_LINK_DELAY_MS);
  });

  it("stops calling the provider after a rate limit", async () => {
    const searchProducts = vi.fn(async () => {
      throw new PodError(PodErrorCode.RateLimited, 429);
    });
    const summary = await runGroupLink({
      provider: { ...createFakePodProvider(), searchProducts },
      variants: [variant("a", "A5"), variant("b", "A4")],
      save: async () => null,
      sleep: noSleep,
    });
    expect(searchProducts).toHaveBeenCalledTimes(1);
    expect(summary.failed).toHaveLength(1);
    expect(summary.skipped[0]?.reason).toBe(GroupLinkSkip.NotAttempted);
  });
});
