import { describe, expect, it } from "vitest";
import { PodErrorCode } from "@/lib/shared/pod/errors";
import {
  FAKE_QUEUED_DELETE_READS,
  FAKE_TEMPLATE_ID,
  FAKE_TEMPLATE_PLACEHOLDER,
  FAKE_TEMPLATE_PRODUCT_UID,
  FAKE_TEMPLATE_VARIANT_ID,
  FakeFailure,
  createFakePodProvider,
} from "@/lib/shared/pod/fake";
import {
  createGelatoPodProvider,
  type GelatoFetch,
} from "@/lib/shared/pod/gelato/gelato-provider.server";
import { GELATO_ECOMMERCE_BASE_URL } from "@/lib/shared/pod/gelato/endpoints";
import { GelatoUnconfirmed, GelatoUnconfirmedEndpoint } from "@/lib/shared/pod/gelato/unconfirmed";
import type { PodProvider } from "@/lib/shared/pod/provider";
import {
  PodLookupKind,
  PodOrderStatus,
  PodStoreConnection,
  PodStoreProductStatus,
  type PodOrderInput,
  type PodStoreCreateInput,
} from "@/lib/shared/pod/types";

const Scenario = {
  Normal: "normal",
  LostResponse: "lost_response",
  Conflict: "conflict",
  Split: "split",
  SearchRateLimited: "search_rate_limited",
  StoreLostResponse: "store_lost_response",
  StoreRejected: "store_rejected",
  StoreDeleteNotApplied: "store_delete_not_applied",
  StoreDeleteQueued: "store_delete_queued",
  StorePublishError: "store_publish_error",
  StorePublishQueued: "store_publish_queued",
} as const;
type Scenario = (typeof Scenario)[keyof typeof Scenario];

const REFERENCE = "MP-2001-R2";
const PRODUCT_UID = "fake-frame-30x40";

const input: PodOrderInput = {
  referenceId: REFERENCE,
  customerReferenceId: "cust-1",
  currency: "EUR",
  shipmentMethodUid: "fake-standard",
  recipient: {
    name: "Ana Silva",
    email: "ana@example.com",
    country: "PT",
    postalCode: "1000-001",
    city: "Lisboa",
    addressLine1: "Rua A 1",
  },
  items: [
    {
      itemReferenceId: `${REFERENCE}-1`,
      productUid: "fake-frame-30x40",
      quantity: 1,
      files: [{ type: "default", url: "https://files.example.com/a.pdf" }],
    },
  ],
};

const FAKE_FAILURES: Record<Scenario, FakeFailure | undefined> = {
  [Scenario.Normal]: undefined,
  [Scenario.LostResponse]: FakeFailure.CreateLostResponse,
  [Scenario.Conflict]: FakeFailure.CreateConflict,
  [Scenario.Split]: FakeFailure.MultipleOrders,
  [Scenario.SearchRateLimited]: FakeFailure.SearchRateLimited,
  [Scenario.StoreLostResponse]: FakeFailure.StoreCreateLostResponse,
  [Scenario.StoreRejected]: FakeFailure.StoreCreateRejected,
  [Scenario.StoreDeleteNotApplied]: FakeFailure.StoreDeleteNotApplied,
  [Scenario.StoreDeleteQueued]: FakeFailure.StoreDeleteQueued,
  [Scenario.StorePublishError]: FakeFailure.StorePublishError,
  [Scenario.StorePublishQueued]: FakeFailure.StorePublishQueued,
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

type StoredOrder = { id: string; orderReferenceId: string; fulfillmentStatus: string };

type StoredStoreProduct = {
  id: string;
  storeId: string;
  title: string;
  description: string;
  tags: string[];
  status: string;
  variants: { id: string; productUid: string; connectionStatus: string }[];
  externalId: string;
};

const STORE_ID = "store-1";
const STORE_BASE = `${GELATO_ECOMMERCE_BASE_URL}/stores/${STORE_ID}/products`;

const gelatoStoreFixture = (scenario: Scenario): GelatoFetch => {
  const products: StoredStoreProduct[] = [];
  let reads = 0;
  let deletedPending: string | null = null;
  let publishedPending: string | null = null;
  const find = (url: string) => {
    const id = decodeURIComponent(
      url
        .slice(STORE_BASE.length + 1)
        .replace(/:(publish|disconnect)$/, "")
        .split("?")[0] ?? "",
    );
    return products.find((product) => product.id === id);
  };
  const storeCreate = (body: {
    title: string;
    description: string;
    tags: string[];
    variants: { templateVariantId: string }[];
  }): Response => {
    const product: StoredStoreProduct = {
      id: `gp-${products.length + 1}`,
      storeId: STORE_ID,
      title: body.title,
      description: body.description,
      tags: body.tags,
      status: "created",
      externalId: "ext-1",
      variants: body.variants.map((_, index) => ({
        id: `gv-${index + 1}`,
        productUid: FAKE_TEMPLATE_PRODUCT_UID,
        connectionStatus: "connected",
      })),
    };
    products.push(product);
    if (scenario === Scenario.StoreLostResponse) throw new TypeError("connection lost");
    if (scenario === Scenario.StoreRejected) {
      products.pop();
      return json({ message: "bad" }, 400);
    }
    return json(product);
  };
  const read = (product: StoredStoreProduct): Response => {
    reads += 1;
    if (publishedPending === product.id) {
      product.status = "active";
      publishedPending = null;
    }
    if (deletedPending === product.id && reads > FAKE_QUEUED_DELETE_READS + 1) {
      products.splice(products.indexOf(product), 1);
      deletedPending = null;
      return json({ code: "NOT_FOUND" }, 404);
    }
    return json(product);
  };
  return async (url, init) => {
    const method = init.method ?? "GET";
    if (url.includes("/templates/") && !url.endsWith(`/templates/${FAKE_TEMPLATE_ID}`)) {
      return json({}, 404);
    }
    if (url.includes("/templates/")) {
      return json({
        id: FAKE_TEMPLATE_ID,
        templateName: "Fake template A4",
        title: "Fake poster A4",
        variants: [
          {
            id: FAKE_TEMPLATE_VARIANT_ID,
            title: "A4",
            productUid: FAKE_TEMPLATE_PRODUCT_UID,
            variantOptions: [{ name: "Size", value: "A4" }],
            imagePlaceholders: [
              { name: FAKE_TEMPLATE_PLACEHOLDER, printArea: "front", height: 308.29, width: 218 },
            ],
          },
        ],
      });
    }
    if (method === "POST" && url.endsWith(":create-from-template")) {
      return storeCreate(JSON.parse(String(init.body)));
    }
    if (method === "GET" && url.startsWith(`${STORE_BASE}?`)) {
      return json({ products });
    }
    const product = find(url);
    if (!product) return json({ code: "NOT_FOUND" }, 404);
    if (method === "POST" && url.endsWith(":publish")) {
      const failed = scenario === Scenario.StorePublishError;
      const queued = scenario === Scenario.StorePublishQueued;
      product.status = failed ? "publishing_error" : queued ? "publishing" : "active";
      publishedPending = queued ? product.id : publishedPending;
      return json(product);
    }
    if (method === "POST" && url.endsWith(":disconnect")) {
      product.variants.forEach((variant) => (variant.connectionStatus = "not_connected"));
      return json(product);
    }
    if (method === "PUT") {
      const body = JSON.parse(String(init.body));
      Object.assign(product, { title: body.title, description: body.description, tags: body.tags });
      return json(product);
    }
    if (method === "DELETE" && scenario === Scenario.StoreDeleteNotApplied) {
      return new Response('"Cant delete product."', { status: 200 });
    }
    if (method === "DELETE") {
      const queued = scenario === Scenario.StoreDeleteQueued;
      deletedPending = queued ? product.id : deletedPending;
      reads = queued ? 0 : reads;
      products.splice(products.indexOf(product), queued ? 0 : 1);
      return json({ error: { code: 0, message: "" }, data: {} });
    }
    return read(product);
  };
};

const gelatoFixture = (scenario: Scenario): GelatoFetch => {
  const stored: StoredOrder[] = [];
  const store = (reference: string) => {
    if (!stored.some((order) => order.orderReferenceId === reference)) {
      stored.push({
        id: `g-${stored.length + 1}`,
        orderReferenceId: reference,
        fulfillmentStatus: "created",
      });
    }
  };
  const byId = (url: string, suffix: string) =>
    stored.find(
      (entry) =>
        entry.id === decodeURIComponent(url.split("/v4/orders/")[1]?.replace(suffix, "") ?? ""),
    );
  const create = (reference: string): Response => {
    store(reference);
    if (scenario === Scenario.LostResponse) throw new TypeError("connection lost");
    if (scenario === Scenario.Conflict) return json({ message: "duplicate" }, 409);
    return json(stored.find((order) => order.orderReferenceId === reference));
  };
  const search = (wanted: string[]): Response => {
    if (scenario === Scenario.SearchRateLimited) return json({}, 429);
    const orders = stored.filter((order) => wanted.includes(order.orderReferenceId));
    const [first] = orders;
    const split = scenario === Scenario.Split && first;
    return json({ orders: split ? [first, { ...first, id: "g-split" }] : orders });
  };
  const cancel = (url: string): Response => {
    const order = byId(url, ":cancel");
    if (!order) return json({}, 404);
    order.fulfillmentStatus = "canceled";
    return new Response(null, { status: 204 });
  };
  const product = (url: string): Response => {
    const uid = decodeURIComponent(url.split("/v3/products/")[1] ?? "");
    if (uid !== PRODUCT_UID) return json({}, 404);
    return json({
      productUid: PRODUCT_UID,
      attributes: { Orientation: "ver" },
      dimensions: {
        Width: { value: 300, measureUnit: "mm" },
        Height: { value: 400, measureUnit: "mm" },
      },
      supportedCountries: ["PT", "BR"],
      notSupportedCountries: ["US"],
      isStockable: true,
    });
  };
  const catalogSearch = (url: string, body: { attributeFilters?: Record<string, string[]> }) => {
    if (!url.includes("/v3/catalogs/posters/")) return json({}, 404);
    const filters = Object.entries(body.attributeFilters ?? {});
    const all: Record<string, Record<string, string>> = {
      "fake-poster-a4-matte": { PaperFormat: "A4" },
      "fake-poster-a4-silk": { PaperFormat: "A4" },
      "fake-poster-a5-matte": { PaperFormat: "A5" },
    };
    const products = Object.entries(all)
      .filter(([, attributes]) =>
        filters.every(([name, values]) => values.includes(attributes[name] ?? "")),
      )
      .map(([productUid, attributes]) => ({ productUid, attributes }));
    return json({ products, hits: {} });
  };
  const storeRoutes = gelatoStoreFixture(scenario);
  return async (url, init) => {
    if (url.startsWith(GELATO_ECOMMERCE_BASE_URL)) return storeRoutes(url, init);
    if (url.endsWith("/stock/region-availability")) {
      const wanted: string[] = JSON.parse(String(init.body)).products;
      return json({
        productsAvailability: wanted.map((uid) => ({
          productUid: uid,
          availability: [{ stockRegionUid: "EU", status: "in-stock", replenishmentDate: null }],
        })),
      });
    }
    if (url.includes("/products:search")) {
      return catalogSearch(url, JSON.parse(String(init.body)));
    }
    if (url.includes("/v3/products/")) return product(url);
    const post = init.method === "POST";
    const body = typeof init.body === "string" ? JSON.parse(init.body) : null;
    if (post && url.endsWith("/v4/orders")) return create(body.orderReferenceId);
    if (post && url.endsWith("/v4/orders:search")) return search(body.orderReferenceIds);
    if (post && url.endsWith(":cancel")) return cancel(url);
    const order = byId(url, "");
    return order ? json(order) : json({}, 404);
  };
};

type Adapter = { name: string; build: (scenario: Scenario) => PodProvider };

const adapters: Adapter[] = [
  {
    name: "fake",
    build: (scenario) => {
      const failure = FAKE_FAILURES[scenario];
      return createFakePodProvider(failure ? { failure } : {});
    },
  },
  {
    name: "gelato",
    build: (scenario) =>
      createGelatoPodProvider({
        apiKey: "test-key",
        storeId: STORE_ID,
        updateConfirmed: true,
        fetch: gelatoFixture(scenario),
        sleep: async () => undefined,
        now: () => new Date(0),
      }),
  },
];

describe.each(adapters)("pod provider contract: $name", ({ name, build }) => {
  const noOrderLookup =
    name === "gelato" ? PodLookupKind.NoneConfirmed : PodLookupKind.Inconclusive;
  it("creates an order and finds it by the same reference", async () => {
    const provider = build(Scenario.Normal);
    const created = await provider.createOrder(input);
    expect(created).toMatchObject({ kind: "created", order: { referenceId: REFERENCE } });
    const lookup = await provider.findOrderByReference(REFERENCE);
    expect(lookup).toMatchObject({ kind: PodLookupKind.Found, order: { referenceId: REFERENCE } });
    if (created.kind === "created" && lookup.kind === PodLookupKind.Found) {
      expect(lookup.order.externalId).toBe(created.order.externalId);
    }
  });

  it("answers an unknown reference according to the confirmed search filter", async () => {
    expect(GelatoUnconfirmed.SearchReferenceFilter).toBe(true);
    const lookup = await build(Scenario.Normal).findOrderByReference("MP-UNKNOWN");
    expect(lookup.kind).toBe(noOrderLookup);
  });

  it("answers a lost create response with unknown_outcome, then finds the order", async () => {
    const provider = build(Scenario.LostResponse);
    const result = await provider.createOrder(input);
    expect(result).toMatchObject({ kind: "unknown_outcome", referenceId: REFERENCE });
    expect(await provider.findOrderByReference(REFERENCE)).toMatchObject({
      kind: PodLookupKind.Found,
    });
  });

  it("answers a duplicate-reference conflict with unknown_outcome, never a definite failure", async () => {
    const provider = build(Scenario.Conflict);
    expect(await provider.createOrder(input)).toMatchObject({ kind: "unknown_outcome" });
  });

  it("rejects invalid input with a typed error before any order exists", async () => {
    const provider = build(Scenario.Normal);
    await expect(provider.createOrder({ ...input, items: [] })).rejects.toMatchObject({
      code: PodErrorCode.InvalidRequest,
    });
    await expect(provider.createOrder({ ...input, referenceId: "bad ref" })).rejects.toMatchObject({
      code: PodErrorCode.InvalidRequest,
    });
    expect(() => provider.validateOrderInput?.({ ...input, items: [] })).toThrowError();
    expect(await provider.findOrderByReference(REFERENCE)).toMatchObject({ kind: noOrderLookup });
  });

  it("raises a non-retryable multiple_orders error and never picks one", async () => {
    const provider = build(Scenario.Split);
    await provider.createOrder(input);
    await expect(provider.findOrderByReference(REFERENCE)).rejects.toMatchObject({
      code: PodErrorCode.MultipleOrders,
      retryable: false,
    });
  });

  it("raises a retryable rate_limited error on search", async () => {
    const provider = build(Scenario.SearchRateLimited);
    await expect(provider.findOrderByReference(REFERENCE)).rejects.toMatchObject({
      code: PodErrorCode.RateLimited,
      retryable: true,
    });
  });

  it("types an unknown external id as not_found and never as none_confirmed (S2-03)", async () => {
    await expect(build(Scenario.Normal).getOrder("g-missing")).rejects.toMatchObject({
      code: PodErrorCode.NotFound,
    });
  });

  it("returns the same typed product fields from getProduct", async () => {
    const product = await build(Scenario.Normal).getProduct(PRODUCT_UID);
    expect(product).toMatchObject({
      productUid: PRODUCT_UID,
      dimensionsMm: { widthMm: 300, heightMm: 400 },
      orientation: "ver",
      attributes: { Orientation: "ver" },
      supportedCountries: ["BR", "PT"],
      notSupportedCountries: ["US"],
      isStockable: true,
    });
  });

  it("searches a catalog by attribute filters with the same candidate uids", async () => {
    const provider = build(Scenario.Normal);
    const a4 = await provider.searchProducts?.({
      catalogUid: "posters",
      attributeFilters: { PaperFormat: ["A4"] },
    });
    expect(a4?.map((item) => item.productUid).sort()).toEqual([
      "fake-poster-a4-matte",
      "fake-poster-a4-silk",
    ]);
    const none = await provider.searchProducts?.({
      catalogUid: "posters",
      attributeFilters: { PaperFormat: ["ZZ"] },
    });
    expect(none).toEqual([]);
    await expect(
      provider.searchProducts?.({ catalogUid: "unknown", attributeFilters: {} }),
    ).rejects.toMatchObject({ code: PodErrorCode.NotFound });
  });

  it("returns regional availability with typed statuses and enforces the request size", async () => {
    const provider = build(Scenario.Normal);
    const result = await provider.getRegionAvailability?.([PRODUCT_UID]);
    expect(result?.[0]?.productUid).toBe(PRODUCT_UID);
    expect(result?.[0]?.regions[0]).toMatchObject({ regionUid: "EU", status: "in_stock" });
    await expect(provider.getRegionAvailability?.([])).rejects.toMatchObject({
      code: PodErrorCode.InvalidRequest,
    });
  });

  it("types an unknown product uid as not_found", async () => {
    await expect(build(Scenario.Normal).getProduct("unknown-uid")).rejects.toMatchObject({
      code: PodErrorCode.NotFound,
      retryable: false,
    });
  });

  it("cancels an order and reports the canceled status", async () => {
    const provider = build(Scenario.Normal);
    const created = await provider.createOrder(input);
    const externalId = created.kind === "created" ? created.order.externalId : "";
    const canceled = await provider.cancelOrder(externalId);
    expect(canceled.status).toBe(PodOrderStatus.Canceled);
  });
});

const TAG = "mp-0123456789ab";

const storeInput: PodStoreCreateInput = {
  templateId: FAKE_TEMPLATE_ID,
  title: "Print",
  descriptionHtml: "<p>Text</p>",
  tags: [TAG],
  variants: [
    {
      templateVariantId: FAKE_TEMPLATE_VARIANT_ID,
      placeholders: [
        { name: FAKE_TEMPLATE_PLACEHOLDER, fileUrl: "https://files.example.com/a.png" },
      ],
    },
  ],
};

const createdProduct = async (provider: PodProvider) => {
  const result = await provider.createStoreProductFromTemplate?.(storeInput);
  if (result?.kind !== "created") throw new Error("expected created");
  return result.product;
};

describe.each(adapters)("pod store contract: $name", ({ build }) => {
  it("reads the template with variant uid, options and placeholder area", async () => {
    const template = await build(Scenario.Normal).getTemplate?.(FAKE_TEMPLATE_ID);
    expect(template?.variants[0]).toMatchObject({
      id: FAKE_TEMPLATE_VARIANT_ID,
      productUid: FAKE_TEMPLATE_PRODUCT_UID,
      options: [{ name: "Size", value: "A4" }],
      imagePlaceholders: [
        { name: FAKE_TEMPLATE_PLACEHOLDER, printArea: "front", widthMm: 218, heightMm: 308.29 },
      ],
    });
    await expect(build(Scenario.Normal).getTemplate?.("missing")).rejects.toMatchObject({
      code: PodErrorCode.NotFound,
    });
  });

  it("creates a draft store product with the template uid and the tag", async () => {
    const product = await createdProduct(build(Scenario.Normal));
    expect(product.status).toBe(PodStoreProductStatus.Created);
    expect(product.tags).toContain(TAG);
    expect(product.variants[0]).toMatchObject({
      productUid: FAKE_TEMPLATE_PRODUCT_UID,
      connection: PodStoreConnection.Connected,
    });
  });

  it("answers a lost create response with unknown_outcome, then finds it by tag only when confirmed", async () => {
    const provider = build(Scenario.StoreLostResponse);
    expect(await provider.createStoreProductFromTemplate?.(storeInput)).toMatchObject({
      kind: "unknown_outcome",
    });
    expect(await provider.findStoreProductByTag?.(TAG)).toMatchObject({
      kind: PodLookupKind.Found,
    });
    expect(await provider.findStoreProductByTag?.("mp-other")).toMatchObject({
      kind: PodLookupKind.Inconclusive,
    });
  });

  it("throws a typed error on a definite create rejection", async () => {
    await expect(
      build(Scenario.StoreRejected).createStoreProductFromTemplate?.(storeInput),
    ).rejects.toMatchObject({ code: PodErrorCode.InvalidRequest });
  });

  it("updates title, description and tags while keeping the correlation tag", async () => {
    const provider = build(Scenario.Normal);
    const product = await createdProduct(provider);
    const updated = await provider.updateStoreProduct?.(product.id, {
      title: "New",
      descriptionHtml: "<p>New</p>",
      tags: ["extra"],
    });
    expect(updated).toMatchObject({ title: "New", descriptionHtml: "<p>New</p>" });
    expect(updated?.tags).toEqual(expect.arrayContaining(["extra", TAG]));
  });

  it("publishes straight to active on a store without an external platform", async () => {
    const provider = build(Scenario.Normal);
    const product = await createdProduct(provider);
    const published = await provider.publishStoreProduct?.(product.id, { visible: false });
    expect(published?.status).toBe(PodStoreProductStatus.Active);
  });

  it("publishes through publishing to active when the store queues it", async () => {
    const provider = build(Scenario.StorePublishQueued);
    const product = await createdProduct(provider);
    const published = await provider.publishStoreProduct?.(product.id, { visible: false });
    expect(published?.status).toBe(PodStoreProductStatus.Publishing);
    expect((await provider.getStoreProduct?.(product.id))?.status).toBe(
      PodStoreProductStatus.Active,
    );
  });

  it("reports a publishing error as a status, not a throw", async () => {
    const provider = build(Scenario.StorePublishError);
    const product = await createdProduct(provider);
    const published = await provider.publishStoreProduct?.(product.id, { visible: false });
    expect(published?.status).toBe(PodStoreProductStatus.PublishingError);
  });

  it("disconnects every variant", async () => {
    const provider = build(Scenario.Normal);
    const product = await createdProduct(provider);
    const result = await provider.disconnectStoreProduct?.(product.id);
    expect(result?.variants.every((v) => v.connection === PodStoreConnection.NotConnected)).toBe(
      true,
    );
  });

  it("deletes and then answers 404 on a later read", async () => {
    const provider = build(Scenario.Normal);
    const product = await createdProduct(provider);
    expect(await provider.deleteStoreProduct?.(product.id)).toEqual({ kind: "deleted" });
    await expect(provider.getStoreProduct?.(product.id)).rejects.toMatchObject({
      code: PodErrorCode.NotFound,
    });
  });

  it("never reports deleted when the provider did not apply the delete", async () => {
    const provider = build(Scenario.StoreDeleteNotApplied);
    const product = await createdProduct(provider);
    expect(await provider.deleteStoreProduct?.(product.id)).toMatchObject({ kind: "not_applied" });
    expect((await provider.getStoreProduct?.(product.id))?.id).toBe(product.id);
  });

  it("reports pending while a queued delete is still visible", async () => {
    const provider = build(Scenario.StoreDeleteQueued);
    const product = await createdProduct(provider);
    expect(await provider.deleteStoreProduct?.(product.id)).toEqual({ kind: "pending" });
  });

  it("types an unknown store product as not_found", async () => {
    await expect(build(Scenario.Normal).getStoreProduct?.("missing")).rejects.toMatchObject({
      code: PodErrorCode.NotFound,
    });
  });
});

describe("unconfirmed constants", () => {
  it("keeps every unconfirmed contract flag off until the portal confirms it", () => {
    const confirmed = [
      "QuoteContract",
      "SearchReferenceFilter",
      "StoreListQueryStringPaging",
      "StoreEcommerceHostSharesApiKey",
    ];
    for (const [flag, value] of Object.entries(GelatoUnconfirmed)) {
      expect(value, flag).toBe(confirmed.includes(flag));
    }
  });

  it("flags the quote, search and cancel paths", () => {
    expect(GelatoUnconfirmedEndpoint).toEqual({
      Quote: "/v4/orders:quote",
      Search: "/v4/orders:search",
      Cancel: "/v4/orders/{orderId}:cancel",
      StoreList: "/stores/{storeId}/products",
      StoreCreateFromTemplate: "/stores/{storeId}/products:create-from-template",
    });
  });
});

describe("S2-08 deterministic reference pass-through", () => {
  it("sends the same reference and body for the same input and for a -R suffix", async () => {
    const bodies: string[] = [];
    const capture: GelatoFetch = async (_url, init) => {
      bodies.push(String(init.body));
      return json({ id: "g-1", orderReferenceId: REFERENCE, fulfillmentStatus: "created" });
    };
    const provider = createGelatoPodProvider({ apiKey: "k", fetch: capture });
    await provider.createOrder(input);
    await provider.createOrder(structuredClone(input));
    expect(bodies[0]).toBe(bodies[1]);
    expect(JSON.parse(bodies[0] ?? "{}").orderReferenceId).toBe(REFERENCE);
    expect(() =>
      provider.validateOrderInput?.({ ...input, referenceId: "MP-2001-R10" }),
    ).not.toThrow();
  });
});
