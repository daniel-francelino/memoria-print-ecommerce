import { describe, expect, it } from "vitest";
import {
  POD_LINK_NOT_VALIDATED_NOTE,
  POD_SNAPSHOT_KEY,
  PodInspectKind,
  buildProductSnapshot,
  deriveDestinations,
  inspectPodProduct,
  podInspectMessages,
  prepareLinkSpec,
  readSnapshot,
  specTextBytes,
  stripSnapshot,
  withSnapshot,
} from "@/lib/erp/pod/product-inspect";
import { FakeFailure, createFakePodProvider } from "@/lib/shared/pod/fake";
import { PodError, PodErrorCode } from "@/lib/shared/pod/errors";
import type { PodProvider } from "@/lib/shared/pod/provider";

const KNOWN = "fake-frame-30x40";
const spec = {
  width_px: 100,
  height_px: 200,
  bleed_px: 0,
  orientation: "any",
  formats: ["image/png"],
};

const failing = (error: PodError): PodProvider => ({
  ...createFakePodProvider(),
  getProduct: async () => {
    throw error;
  },
});

describe("deriveDestinations", () => {
  it("proposes supported minus unsupported and lists the blocked ones", () => {
    expect(deriveDestinations(["PT", "BR", "ES", "PT"], ["BR", "US"])).toEqual({
      proposed: ["ES", "PT"],
      blocked: ["BR", "US"],
    });
  });

  it("returns nothing when the provider sent no lists", () => {
    expect(deriveDestinations(undefined, undefined)).toEqual({ proposed: [], blocked: [] });
  });
});

describe("inspectPodProduct", () => {
  it("returns the product view with proposed and blocked destinations", async () => {
    const result = await inspectPodProduct(createFakePodProvider(), KNOWN);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.product.proposedDestinations).toEqual(["BR", "PT"]);
    expect(result.product.blockedDestinations).toEqual(["US"]);
    expect(result.product.snapshot).toMatchObject({ widthMm: 300, heightMm: 400 });
  });

  it.each([
    [new PodError(PodErrorCode.NotFound, 404), PodInspectKind.NotFound],
    [new PodError(PodErrorCode.Auth, 401), PodInspectKind.Auth],
    [new PodError(PodErrorCode.RateLimited, 429), PodInspectKind.RateLimited],
    [new PodError(PodErrorCode.Unavailable, 503), PodInspectKind.Unavailable],
    [new PodError(PodErrorCode.Timeout), PodInspectKind.Unavailable],
    [new PodError(PodErrorCode.InvalidRequest, 400), PodInspectKind.Rejected],
  ])("fails closed with a clear message for %s", async (error, kind) => {
    const result = await inspectPodProduct(failing(error), KNOWN);
    expect(result).toEqual({ ok: false, kind, message: podInspectMessages[kind] });
  });

  it("reports an unknown uid on the fake provider as not found", async () => {
    const result = await inspectPodProduct(createFakePodProvider(), "missing");
    expect(result).toMatchObject({ ok: false, kind: PodInspectKind.NotFound });
  });
});

describe("snapshot in the spec", () => {
  it("round-trips through the spec jsonb and never carries country lists", async () => {
    const product = await createFakePodProvider().getProduct(KNOWN);
    const snapshot = buildProductSnapshot(product);
    const stored = withSnapshot(spec, snapshot);
    expect(readSnapshot(stored)).toEqual(snapshot);
    expect(Object.keys(stored[POD_SNAPSHOT_KEY] as object).sort()).toEqual([
      "attributes",
      "height_mm",
      "is_stockable",
      "not_supported_count",
      "orientation",
      "supported_count",
      "width_mm",
    ]);
  });

  it("drops a client-supplied snapshot and ignores malformed ones", () => {
    const forged = { ...spec, [POD_SNAPSHOT_KEY]: { width_mm: 1 } };
    expect(stripSnapshot(forged)).toEqual(spec);
    expect(readSnapshot({ [POD_SNAPSHOT_KEY]: "x" })).toBeNull();
    expect(readSnapshot(null)).toBeNull();
  });

  it("measures utf-8 bytes plus jsonb spacing", () => {
    expect(specTextBytes({ a: "ã" })).toBe(new TextEncoder().encode('{"a":"ã"}').length + 1);
  });

  it("omits a multibyte snapshot that would pass a character count but not the byte cap", () => {
    const multibyte = {
      attributes: { a: "ã".repeat(2000) },
      widthMm: null,
      heightMm: null,
      orientation: null,
      isStockable: null,
      supportedCount: null,
      notSupportedCount: null,
    };
    expect(JSON.stringify(withSnapshot(spec, multibyte)).length).toBeLessThan(3800);
    expect(withSnapshot(spec, multibyte)).toEqual(spec);
  });

  it("omits the snapshot instead of overflowing the spec limit", () => {
    const huge = {
      attributes: { a: "x".repeat(4000) },
      widthMm: null,
      heightMm: null,
      orientation: null,
      isStockable: null,
      supportedCount: null,
      notSupportedCount: null,
    };
    expect(withSnapshot(spec, huge)).toEqual(spec);
  });
});

describe("prepareLinkSpec", () => {
  it("replaces a forged snapshot in the incoming spec with the provider one", async () => {
    const result = await prepareLinkSpec({
      provider: createFakePodProvider(),
      productUid: KNOWN,
      spec: { ...spec, [POD_SNAPSHOT_KEY]: { width_mm: 1, attributes: { x: "y" } } },
      existing: null,
    });
    expect(result.ok && readSnapshot(result.spec)).toMatchObject({ widthMm: 300, attributes: {} });
  });

  it("drops a forged snapshot when the provider fails and nothing is stored", async () => {
    const result = await prepareLinkSpec({
      provider: createFakePodProvider({ failure: FakeFailure.ServerError }),
      productUid: KNOWN,
      spec: { ...spec, [POD_SNAPSHOT_KEY]: { width_mm: 1 } },
      existing: null,
    });
    expect(result.ok && result.spec).toEqual(spec);
  });

  it("yields an identical spec when an unchanged link is saved again", async () => {
    const first = await prepareLinkSpec({
      provider: createFakePodProvider(),
      productUid: KNOWN,
      spec,
      existing: null,
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const again = await prepareLinkSpec({
      provider: createFakePodProvider(),
      productUid: KNOWN,
      spec,
      existing: { productUid: KNOWN, spec: first.spec },
    });
    expect(again.ok && again.spec).toEqual(first.spec);
    expect(JSON.stringify(again.ok && again.spec)).toBe(JSON.stringify(first.spec));
  });

  it("blocks the save when the provider does not know the uid", async () => {
    const result = await prepareLinkSpec({
      provider: createFakePodProvider(),
      productUid: "missing",
      spec,
      existing: null,
    });
    expect(result).toEqual({
      ok: false,
      kind: PodInspectKind.NotFound,
      message: podInspectMessages[PodInspectKind.NotFound],
    });
  });

  it("saves with a validated snapshot when the uid exists", async () => {
    const result = await prepareLinkSpec({
      provider: createFakePodProvider(),
      productUid: KNOWN,
      spec,
      existing: null,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.warning).toBeNull();
    expect(readSnapshot(result.spec)).toMatchObject({ widthMm: 300, heightMm: 400 });
    expect(result.spec["width_px"]).toBe(100);
  });

  it("keeps the link as a draft with a clear warning when the API fails", async () => {
    const result = await prepareLinkSpec({
      provider: createFakePodProvider({ failure: FakeFailure.ServerError }),
      productUid: KNOWN,
      spec,
      existing: null,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.warning).toContain(podInspectMessages[PodInspectKind.Unavailable]);
    expect(result.warning).toContain(POD_LINK_NOT_VALIDATED_NOTE);
    expect(readSnapshot(result.spec)).toBeNull();
    expect(result.spec).toEqual(spec);
  });

  it("carries the stored snapshot over only for the same product on API failure", async () => {
    const product = await createFakePodProvider().getProduct(KNOWN);
    const existingSpec = withSnapshot(spec, buildProductSnapshot(product));
    const provider = createFakePodProvider({ failure: FakeFailure.Timeout });
    const same = await prepareLinkSpec({
      provider,
      productUid: KNOWN,
      spec,
      existing: { productUid: KNOWN, spec: existingSpec },
    });
    const other = await prepareLinkSpec({
      provider,
      productUid: "fake-poster-50x70",
      spec,
      existing: { productUid: KNOWN, spec: existingSpec },
    });
    expect(same.ok && readSnapshot(same.spec)).toMatchObject({ widthMm: 300 });
    expect(other.ok && readSnapshot(other.spec)).toBeNull();
  });

  it("saves as an unvalidated draft when no provider is configured", async () => {
    const result = await prepareLinkSpec({
      provider: null,
      productUid: KNOWN,
      spec,
      existing: null,
    });
    expect(result).toMatchObject({ ok: true });
    if (result.ok)
      expect(result.warning).toContain(podInspectMessages[PodInspectKind.NotConfigured]);
  });
});
