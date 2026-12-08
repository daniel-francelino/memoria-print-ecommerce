import { describe, expect, it, vi } from "vitest";
import { PodErrorCode } from "@/lib/shared/pod/errors";
import {
  GELATO_API_KEY_HEADER,
  GELATO_ECOMMERCE_BASE_URL,
} from "@/lib/shared/pod/gelato/endpoints";
import {
  createGelatoPodProvider,
  type GelatoFetch,
} from "@/lib/shared/pod/gelato/gelato-provider.server";
import {
  buildCreateFromTemplateRequest,
  buildUpdateBody,
  mapStoreProduct,
  mapStoreStatus,
} from "@/lib/shared/pod/gelato/mapping";
import { gelatoStoreProductSchema } from "@/lib/shared/pod/gelato/schemas";
import { GelatoUnconfirmed } from "@/lib/shared/pod/gelato/unconfirmed";
import { PodLookupKind, PodStoreProductStatus } from "@/lib/shared/pod/types";

const STORE_ID = "store-1";
const PRODUCT_ID = "prod-1";
const PRODUCT_URL = `${GELATO_ECOMMERCE_BASE_URL}/stores/${STORE_ID}/products/${PRODUCT_ID}`;
const TAG = "mp-0123456789ab";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const build = (fetchImpl: GelatoFetch, storeId: string | null = STORE_ID, updateConfirmed = true) =>
  createGelatoPodProvider({
    apiKey: "test-key",
    updateConfirmed,
    ...(storeId === null ? {} : { storeId }),
    fetch: fetchImpl,
    now: () => new Date(0),
    sleep: async () => undefined,
  });

const fullProduct = {
  id: PRODUCT_ID,
  storeId: STORE_ID,
  externalId: "ext-9",
  title: "Old",
  description: "<p>Old</p>",
  status: "active",
  previewUrl: "https://preview.example.com/x?sig=1",
  publishingErrorCode: null,
  tags: [TAG, "keep"],
  vendor: "Gelato",
  productType: "Printable",
  collectionsIds: ["c1"],
  productVariantOptions: [{ name: "Size", values: ["A4"] }],
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-02T00:00:00Z",
  variants: [{ id: "v1", productUid: "uid-1", connectionStatus: "connected", extra: 1 }],
};

describe("store mapping", () => {
  it("maps unknown statuses to unknown and keeps known ones", () => {
    expect(mapStoreStatus("weird")).toBe(PodStoreProductStatus.Unknown);
    expect(mapStoreStatus(undefined)).toBe(PodStoreProductStatus.Unknown);
    expect(mapStoreStatus("review_failed")).toBe(PodStoreProductStatus.ReviewFailed);
  });

  it("parses tolerantly and drops malformed variants", () => {
    const parsed = gelatoStoreProductSchema.parse({
      id: "p",
      status: 5,
      tags: "x",
      variants: [{ id: "v1", productUid: "u" }, { nope: true }],
    });
    const product = mapStoreProduct(parsed);
    expect(product.status).toBe(PodStoreProductStatus.Unknown);
    expect(product.tags).toEqual([]);
    expect(product.variants).toHaveLength(1);
  });

  it("always forces draft and hidden on create", () => {
    const body = buildCreateFromTemplateRequest({
      templateId: "t",
      title: "T",
      descriptionHtml: "<p>d</p>",
      tags: [TAG],
      variants: [{ templateVariantId: "tv", placeholders: [{ name: "p", fileUrl: "https://f" }] }],
    });
    expect(body).toMatchObject({
      publishProduct: false,
      isVisibleInTheOnlineStore: false,
      tags: [TAG],
    });
    expect(body).not.toHaveProperty("fitMethod");
  });

  it("builds the update body keeping every non-overlaid field and dropping read-only keys", () => {
    const body = buildUpdateBody(gelatoStoreProductSchema.parse(fullProduct), {
      title: "New",
      descriptionHtml: "<p>New</p>",
      tags: ["other"],
    });
    expect(body).toEqual({
      externalId: "ext-9",
      vendor: "Gelato",
      productType: "Printable",
      collectionsIds: ["c1"],
      productVariantOptions: [{ name: "Size", values: ["A4"] }],
      title: "New",
      description: "<p>New</p>",
      tags: ["other", TAG],
    });
  });
});

describe("store adapter", () => {
  it("fails closed without a store id and rejects unsafe ids", async () => {
    const fetchImpl = vi.fn<GelatoFetch>();
    await expect(build(fetchImpl, null).getStoreProduct?.("p")).rejects.toMatchObject({
      code: PodErrorCode.NotConfigured,
      retryable: false,
    });
    await expect(build(fetchImpl).getStoreProduct?.("../x")).rejects.toMatchObject({
      code: PodErrorCode.InvalidRequest,
    });
    await expect(build(fetchImpl).getTemplate?.("a/b")).rejects.toMatchObject({
      code: PodErrorCode.InvalidRequest,
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("calls the ecommerce host with the api key header", async () => {
    const fetchImpl = vi.fn<GelatoFetch>(async () => json(fullProduct));
    await build(fetchImpl).getStoreProduct?.(PRODUCT_ID);
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe(PRODUCT_URL);
    expect((init?.headers as Record<string, string>)[GELATO_API_KEY_HEADER]).toBe("test-key");
  });

  it("retries reads but never retries writes", async () => {
    const reads = vi.fn<GelatoFetch>(async () => json({}, 503));
    await expect(build(reads).getStoreProduct?.(PRODUCT_ID)).rejects.toMatchObject({
      code: PodErrorCode.Unavailable,
    });
    expect(reads).toHaveBeenCalledTimes(3);
    const writes = vi.fn<GelatoFetch>(async () => json({}, 503));
    await expect(
      build(writes).publishStoreProduct?.(PRODUCT_ID, { visible: false }),
    ).rejects.toBeTruthy();
    expect(writes).toHaveBeenCalledTimes(1);
  });

  const createInput = {
    templateId: "t1",
    title: "T",
    descriptionHtml: "<p>d</p>",
    tags: [TAG],
    variants: [{ templateVariantId: "tv", placeholders: [{ name: "p", fileUrl: "https://f" }] }],
  };

  it("sends publishProduct false on create and returns the response ids", async () => {
    const fetchImpl = vi.fn<GelatoFetch>(async () => json({ ...fullProduct, status: "created" }));
    const result = await build(fetchImpl).createStoreProductFromTemplate?.(createInput);
    expect(result).toMatchObject({ kind: "created", product: { id: PRODUCT_ID } });
    const body = JSON.parse(String(fetchImpl.mock.calls[0]?.[1].body));
    expect(body.publishProduct).toBe(false);
    expect(body.isVisibleInTheOnlineStore).toBe(false);
  });

  it.each([
    ["timeout/network", () => Promise.reject(new TypeError("lost"))],
    ["5xx", async () => json({}, 503)],
    ["409", async () => json({}, 409)],
    ["unreadable body", async () => json({ nope: true })],
  ])("returns unknown_outcome on create %s", async (_name, handler) => {
    const result = await build(handler as GelatoFetch).createStoreProductFromTemplate?.(
      createInput,
    );
    expect(result).toMatchObject({ kind: "unknown_outcome" });
  });

  it.each([400, 401, 403, 404, 429])("throws on a definite create rejection %i", async (status) => {
    await expect(
      build(async () => json({}, status)).createStoreProductFromTemplate?.(createInput),
    ).rejects.toMatchObject({ status });
  });

  it("updates with Get then PUT and sends the merged body", async () => {
    const calls: string[] = [];
    const fetchImpl: GelatoFetch = async (_url, init) => {
      calls.push(init.method ?? "GET");
      return json(fullProduct);
    };
    await build(fetchImpl).updateStoreProduct?.(PRODUCT_ID, {
      title: "N",
      descriptionHtml: "<p>N</p>",
      tags: [],
    });
    expect(calls).toEqual(["GET", "PUT"]);
  });

  it("refuses to PUT while the update contract is unconfirmed, without any call", async () => {
    const fetchImpl = vi.fn<GelatoFetch>(async () => json(fullProduct));
    await expect(
      build(fetchImpl, STORE_ID, false).updateStoreProduct?.(PRODUCT_ID, {
        title: "N",
        descriptionHtml: "<p>N</p>",
        tags: [],
      }),
    ).rejects.toMatchObject({ code: PodErrorCode.NotConfigured });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("reads the unconfirmed flag by default", async () => {
    const provider = createGelatoPodProvider({
      apiKey: "k",
      storeId: STORE_ID,
      fetch: async () => json(fullProduct),
    });
    const attempt = provider.updateStoreProduct?.(PRODUCT_ID, {
      title: "N",
      descriptionHtml: "",
      tags: [],
    });
    if (GelatoUnconfirmed.StoreUpdateKeepsVariants) await expect(attempt).resolves.toBeDefined();
    else await expect(attempt).rejects.toMatchObject({ code: PodErrorCode.NotConfigured });
  });

  it("does not PUT when the Get fails", async () => {
    const fetchImpl = vi.fn<GelatoFetch>(async () => json({}, 404));
    await expect(
      build(fetchImpl).updateStoreProduct?.(PRODUCT_ID, {
        title: "N",
        descriptionHtml: "",
        tags: [],
      }),
    ).rejects.toMatchObject({ code: PodErrorCode.NotFound });
    expect(fetchImpl.mock.calls.every(([, init]) => init.method !== "PUT")).toBe(true);
  });

  const deleteFlow = (deleteResponse: () => Response, getResponse: () => Response) =>
    build(async (_url, init) => (init.method === "DELETE" ? deleteResponse() : getResponse()));

  it("treats 200 with the failure body as not_applied without trusting the 200", async () => {
    const provider = deleteFlow(
      () => new Response('"Cant delete product."', { status: 200 }),
      () => json(fullProduct),
    );
    expect(await provider.deleteStoreProduct?.(PRODUCT_ID)).toMatchObject({ kind: "not_applied" });
  });

  it("counts a delete only after Get answers 404", async () => {
    const gone = deleteFlow(
      () => json({ data: {} }),
      () => json({ code: "NOT_FOUND" }, 404),
    );
    expect(await gone.deleteStoreProduct?.(PRODUCT_ID)).toEqual({ kind: "deleted" });
    const queued = deleteFlow(
      () => json({ data: {} }),
      () => json(fullProduct),
    );
    expect(await queued.deleteStoreProduct?.(PRODUCT_ID)).toEqual({ kind: "pending" });
  });

  it("rethrows a delete failure when the product is still there", async () => {
    const provider = deleteFlow(
      () => json({}, 503),
      () => json(fullProduct),
    );
    await expect(provider.deleteStoreProduct?.(PRODUCT_ID)).rejects.toMatchObject({
      code: PodErrorCode.Unavailable,
    });
  });

  const listPage = (count: number, tagged: string[] = []) =>
    json({
      products: Array.from({ length: count }, (_, index) => ({
        id: `p-${index}`,
        tags: tagged.includes(`p-${index}`) ? [TAG] : [],
      })),
    });

  it("finds a product by tag, and raises multiple_products on duplicates", async () => {
    const found = await build(async () => listPage(3, ["p-1"])).findStoreProductByTag?.(TAG);
    expect(found).toMatchObject({ kind: PodLookupKind.Found, product: { id: "p-1" } });
    await expect(
      build(async () => listPage(3, ["p-0", "p-2"])).findStoreProductByTag?.(TAG),
    ).rejects.toMatchObject({ code: PodErrorCode.MultipleProducts, retryable: false });
  });

  it("stays inconclusive when nothing matches while the tag filter is unconfirmed", async () => {
    expect(GelatoUnconfirmed.StoreListTagFilter).toBe(false);
    const result = await build(async () => listPage(2)).findStoreProductByTag?.(TAG);
    expect(result?.kind).toBe(PodLookupKind.Inconclusive);
  });

  it("pages the list with query string offsets up to the page cap", async () => {
    const fetchImpl = vi.fn<GelatoFetch>(async () => listPage(100));
    await build(fetchImpl).findStoreProductByTag?.(TAG);
    expect(fetchImpl).toHaveBeenCalledTimes(5);
    expect(fetchImpl.mock.calls[1]?.[0]).toContain("offset=100");
  });
});
