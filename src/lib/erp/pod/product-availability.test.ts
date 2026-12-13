import { describe, expect, it, vi } from "vitest";
import {
  PodAvailabilityState,
  checkProductAvailability,
  podAvailabilityMessages,
} from "@/lib/erp/pod/product-availability";
import { buildProductSnapshot, withSnapshot } from "@/lib/erp/pod/product-inspect";
import { PodError, PodErrorCode } from "@/lib/shared/pod/errors";
import { FakeFailure, createFakePodProvider } from "@/lib/shared/pod/fake";
import type { PodProvider } from "@/lib/shared/pod/provider";
import { PodStockStatus } from "@/lib/shared/pod/types";

const STOCKABLE = "fake-frame-30x40";
const NON_STOCKABLE = "fake-poster-50x70";

const linkFor = async (productUid: string) => {
  const product = await createFakePodProvider().getProduct(productUid);
  return { productUid, spec: withSnapshot({}, buildProductSnapshot(product)) };
};

describe("checkProductAvailability", () => {
  it("returns regional stock for a stockable product", async () => {
    const view = await checkProductAvailability({
      provider: createFakePodProvider(),
      link: await linkFor(STOCKABLE),
    });
    expect(view.state).toBe(PodAvailabilityState.Known);
    expect(view.regions.map((item) => item.status)).toEqual([
      PodStockStatus.InStock,
      PodStockStatus.OutOfStockReplenishable,
      PodStockStatus.OutOfStock,
    ]);
  });

  it("does not call the provider for non-stockable, unchecked or missing links", async () => {
    const getRegionAvailability = vi.fn(async () => []);
    const provider: PodProvider = { ...createFakePodProvider(), getRegionAvailability };
    expect(
      await checkProductAvailability({ provider, link: await linkFor(NON_STOCKABLE) }),
    ).toMatchObject({
      state: PodAvailabilityState.NotApplicable,
      message: podAvailabilityMessages.nonStockable,
    });
    expect(
      await checkProductAvailability({ provider, link: { productUid: "x", spec: {} } }),
    ).toMatchObject({ state: PodAvailabilityState.NotApplicable });
    expect(await checkProductAvailability({ provider, link: null })).toMatchObject({
      state: PodAvailabilityState.NotApplicable,
    });
    expect(getRegionAvailability).not.toHaveBeenCalled();
  });

  it("fails closed to unknown, never to available", async () => {
    const link = await linkFor(STOCKABLE);
    const failures = [
      createFakePodProvider({ failure: FakeFailure.ServerError }),
      createFakePodProvider({ failure: FakeFailure.Timeout }),
      createFakePodProvider({ failure: FakeFailure.Malformed }),
    ];
    for (const provider of failures) {
      const view = await checkProductAvailability({ provider, link });
      expect(view.state).toBe(PodAvailabilityState.Unknown);
      expect(view.regions).toEqual([]);
    }
    const rateLimited: PodProvider = {
      ...createFakePodProvider(),
      getRegionAvailability: async () => {
        throw new PodError(PodErrorCode.RateLimited, 429);
      },
    };
    expect((await checkProductAvailability({ provider: rateLimited, link })).state).toBe(
      PodAvailabilityState.Unknown,
    );
    expect((await checkProductAvailability({ provider: null, link })).state).toBe(
      PodAvailabilityState.Unknown,
    );
  });

  it("treats a missing product or only unknown statuses as unknown", async () => {
    const link = await linkFor(STOCKABLE);
    const empty: PodProvider = {
      ...createFakePodProvider(),
      getRegionAvailability: async () => [],
    };
    const onlyUnknown: PodProvider = {
      ...createFakePodProvider(),
      getRegionAvailability: async () => [
        {
          productUid: STOCKABLE,
          regions: [{ regionUid: "EU", status: PodStockStatus.Unknown, replenishmentDate: null }],
        },
      ],
    };
    expect((await checkProductAvailability({ provider: empty, link })).state).toBe(
      PodAvailabilityState.Unknown,
    );
    expect((await checkProductAvailability({ provider: onlyUnknown, link })).state).toBe(
      PodAvailabilityState.Unknown,
    );
  });
});
