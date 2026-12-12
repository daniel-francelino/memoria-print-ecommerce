import type { ValueOf } from "@/lib/shared/enums";
import { assertValidOrderInput, quoteItemReference } from "@/lib/shared/pod/gelato/mapping";
import { PodError, PodErrorCode } from "@/lib/shared/pod/errors";
import { GELATO_CORRELATION_TAG_PREFIX } from "@/lib/shared/pod/gelato/endpoints";
import {
  GELATO_CREATE_AMBIGUOUS_REASON,
  GELATO_DELETE_NOT_APPLIED_REASON,
  GELATO_SEARCH_INCONCLUSIVE_REASON,
  GELATO_STORE_LIST_INCONCLUSIVE_REASON,
} from "@/lib/shared/pod/gelato/unconfirmed";
import type { PodProvider } from "@/lib/shared/pod/provider";
import {
  PodLookupKind,
  PodOrderStatus,
  PodQuoteConfidence,
  PodStockStatus,
  PodStoreConnection,
  PodStoreProductStatus,
  type PodCreateOrderResult,
  type PodOrder,
  type PodOrderInput,
  type PodProduct,
  type PodProductAvailability,
  type PodProductSearchInput,
  type PodRegionStock,
  type PodQuote,
  type PodQuoteInput,
  type PodReferenceLookup,
  type PodStoreCreateInput,
  type PodStoreCreateResult,
  type PodStoreDeleteResult,
  type PodStoreLookup,
  type PodStoreProduct,
  type PodStorePublishOptions,
  type PodStoreUpdateInput,
  type PodTemplate,
} from "@/lib/shared/pod/types";

export const FakeFailure = {
  ClientError: "client_error",
  ServerError: "server_error",
  Malformed: "malformed",
  Timeout: "timeout",
  CreateLostResponse: "create_lost_response",
  SearchFilterIgnored: "search_filter_ignored",
  CreateConflict: "create_conflict",
  MultipleOrders: "multiple_orders",
  SearchRateLimited: "search_rate_limited",
  StoreCreateLostResponse: "store_create_lost_response",
  StoreCreateRejected: "store_create_rejected",
  StoreDeleteNotApplied: "store_delete_not_applied",
  StoreDeleteQueued: "store_delete_queued",
  StorePublishError: "store_publish_error",
  StoreListTagIgnored: "store_list_tag_ignored",
  StoreMultipleProducts: "store_multiple_products",
  StorePublishQueued: "store_publish_queued",
  StoreCreateWithoutVariants: "store_create_without_variants",
} as const;

export type FakeFailure = ValueOf<typeof FakeFailure>;

export type FakePodOptions = {
  failure?: FakeFailure;
  searchFilterConfirmed?: boolean;
  splitQuotes?: boolean;
  now?: () => Date;
};

export const FAKE_PILOT_COUNTRY = "PT";
export const FAKE_AVAILABILITY_MAX = 250;
export const FAKE_QUOTE_TTL_MS = 15 * 60 * 1000;

type FakeProductFixture = {
  title: string;
  unitCents: number;
  countries: string[];
  notSupportedCountries: string[];
  widthMm: number;
  heightMm: number;
  orientation: string;
  isStockable: boolean;
  attributes: Record<string, string>;
};

export const FAKE_PRODUCTS: Readonly<Record<string, FakeProductFixture>> = {
  "fake-frame-30x40": {
    title: "Framed print 30x40",
    unitCents: 2400,
    countries: ["BR", "PT"],
    notSupportedCountries: ["US"],
    widthMm: 300,
    heightMm: 400,
    orientation: "ver",
    isStockable: true,
    attributes: { Orientation: "ver", PaperFormat: "30x40" },
  },
  "fake-poster-50x70": {
    title: "Poster 50x70",
    unitCents: 1500,
    countries: ["PT"],
    notSupportedCountries: ["BR", "US"],
    widthMm: 500,
    heightMm: 700,
    orientation: "ver",
    isStockable: false,
    attributes: { Orientation: "ver", PaperFormat: "50x70" },
  },
  "fake-poster-a4-matte": {
    title: "Poster A4 matte",
    unitCents: 900,
    countries: ["PT"],
    notSupportedCountries: ["US"],
    widthMm: 210,
    heightMm: 297,
    orientation: "ver",
    isStockable: false,
    attributes: {
      Orientation: "ver",
      PaperFormat: "A4",
      UnifiedPaperFormat: "A4-8x12-inch",
      PaperType: "fake-matte",
    },
  },
  "fake-poster-a4-silk": {
    title: "Poster A4 silk",
    unitCents: 950,
    countries: ["PT"],
    notSupportedCountries: ["US"],
    widthMm: 210,
    heightMm: 297,
    orientation: "ver",
    isStockable: false,
    attributes: {
      Orientation: "ver",
      PaperFormat: "A4",
      UnifiedPaperFormat: "A4-8x12-inch",
      PaperType: "fake-silk",
    },
  },
  "fake-poster-a5-matte": {
    title: "Poster A5 matte",
    unitCents: 600,
    countries: ["PT"],
    notSupportedCountries: ["US"],
    widthMm: 148,
    heightMm: 210,
    orientation: "ver",
    isStockable: false,
    attributes: {
      Orientation: "ver",
      PaperFormat: "A5",
      UnifiedPaperFormat: "150x200-mm-6x8-inch",
      PaperType: "fake-matte",
    },
  },
};

export const FAKE_CATALOG_UID = "posters";
export const FAKE_QUEUED_DELETE_READS = 1;
export const FAKE_STORE_ID = "fake-store";
export const FAKE_TEMPLATE_ID = "fake-template-a4";
export const FAKE_TEMPLATE_VARIANT_ID = "fake-template-variant-a4";
export const FAKE_TEMPLATE_PRODUCT_UID = "fake-poster-a4-matte";
export const FAKE_TEMPLATE_PLACEHOLDER = "fake-placeholder";

export const FAKE_TEMPLATES: Readonly<Record<string, PodTemplate>> = {
  [FAKE_TEMPLATE_ID]: {
    id: FAKE_TEMPLATE_ID,
    name: "Fake template A4",
    title: "Fake poster A4",
    variants: [
      {
        id: FAKE_TEMPLATE_VARIANT_ID,
        title: "A4",
        productUid: FAKE_TEMPLATE_PRODUCT_UID,
        options: [{ name: "Size", value: "A4" }],
        imagePlaceholders: [
          { name: FAKE_TEMPLATE_PLACEHOLDER, printArea: "front", widthMm: 218, heightMm: 308.29 },
        ],
      },
    ],
  },
};

const FAKE_STORE_PATH_ID = /^[A-Za-z0-9_-]{1,100}$/;

export const FAKE_STOCK: Readonly<Record<string, PodRegionStock[]>> = {
  "fake-frame-30x40": [
    { regionUid: "EU", status: PodStockStatus.InStock, replenishmentDate: null },
    {
      regionUid: "SA",
      status: PodStockStatus.OutOfStockReplenishable,
      replenishmentDate: "2026-12-20",
    },
    { regionUid: "US-CA", status: PodStockStatus.OutOfStock, replenishmentDate: null },
  ],
};

const FAKE_SHIPMENTS = [
  { method: "fake-standard", cents: 500, minDays: 5, maxDays: 8 },
  { method: "fake-express", cents: 1200, minDays: 2, maxDays: 3 },
];

export function createFakePodProvider(options: FakePodOptions = {}): PodProvider {
  const now = options.now ?? (() => new Date(0));

  function failIfConfigured() {
    if (options.failure === FakeFailure.ClientError)
      throw new PodError(PodErrorCode.InvalidRequest, 400);
    if (options.failure === FakeFailure.ServerError)
      throw new PodError(PodErrorCode.Unavailable, 503);
    if (options.failure === FakeFailure.Timeout) throw new PodError(PodErrorCode.Timeout);
    if (options.failure === FakeFailure.Malformed)
      throw new PodError(PodErrorCode.UnexpectedResponse, 200);
  }

  function fixture(productUid: string): FakeProductFixture {
    const found = FAKE_PRODUCTS[productUid];
    if (!found) throw new PodError(PodErrorCode.NotFound, 404);
    return found;
  }

  const orders = new Map<string, PodOrder>();

  function storeOrder(input: PodOrderInput): PodOrder {
    const existing = orders.get(input.referenceId);
    if (existing) return existing;
    const order: PodOrder = {
      externalId: `fake-order-${orders.size + 1}`,
      referenceId: input.referenceId,
      status: PodOrderStatus.Created,
      details: input,
    };
    orders.set(input.referenceId, order);
    return order;
  }

  function byExternalId(externalId: string): PodOrder {
    const found = [...orders.values()].find((order) => order.externalId === externalId);
    if (!found) throw new PodError(PodErrorCode.NotFound, 404);
    return found;
  }

  const storeProducts = new Map<string, PodStoreProduct>();
  const pendingAdvance = new Set<string>();
  const queuedDeletes = new Map<string, number>();

  function cloneProduct(product: PodStoreProduct): PodStoreProduct {
    return structuredClone(product);
  }

  function advanceQueuedDelete(productId: string) {
    const readsLeft = queuedDeletes.get(productId);
    if (readsLeft === undefined) return;
    if (readsLeft > 0) {
      queuedDeletes.set(productId, readsLeft - 1);
      return;
    }
    storeProducts.delete(productId);
    queuedDeletes.delete(productId);
  }

  function storeProduct(productId: string): PodStoreProduct {
    if (!FAKE_STORE_PATH_ID.test(productId)) throw new PodError(PodErrorCode.InvalidRequest);
    advanceQueuedDelete(productId);
    const found = storeProducts.get(productId);
    if (!found) throw new PodError(PodErrorCode.NotFound, 404);
    return found;
  }

  function createStoreProduct(input: PodStoreCreateInput): PodStoreProduct {
    const template = FAKE_TEMPLATES[input.templateId];
    if (!template) throw new PodError(PodErrorCode.NotFound, 404);
    const variants = input.variants.map((variant, index) => {
      const source = template.variants.find((entry) => entry.id === variant.templateVariantId);
      if (!source) throw new PodError(PodErrorCode.InvalidRequest, 400);
      return {
        id: `fake-store-variant-${storeProducts.size + 1}-${index + 1}`,
        title: source.title,
        productUid: source.productUid,
        connection: PodStoreConnection.Connected,
        externalId: null,
      };
    });
    const product: PodStoreProduct = {
      id: `fake-store-product-${storeProducts.size + 1}`,
      storeId: FAKE_STORE_ID,
      externalId: null,
      title: input.title,
      descriptionHtml: input.descriptionHtml,
      status: PodStoreProductStatus.Created,
      publishingErrorCode: null,
      tags: [...input.tags],
      variants,
      updatedAt: now().toISOString(),
    };
    storeProducts.set(product.id, product);
    return product;
  }

  return {
    provider: "gelato",
    async getTemplate(templateId: string): Promise<PodTemplate> {
      failIfConfigured();
      if (!FAKE_STORE_PATH_ID.test(templateId)) throw new PodError(PodErrorCode.InvalidRequest);
      const found = FAKE_TEMPLATES[templateId];
      if (!found) throw new PodError(PodErrorCode.NotFound, 404);
      return structuredClone(found);
    },
    async createStoreProductFromTemplate(
      input: PodStoreCreateInput,
    ): Promise<PodStoreCreateResult> {
      if (options.failure === FakeFailure.StoreCreateLostResponse) {
        createStoreProduct(input);
        return { kind: "unknown_outcome", reason: PodErrorCode.Timeout };
      }
      if (options.failure === FakeFailure.StoreCreateRejected) {
        throw new PodError(PodErrorCode.InvalidRequest, 400);
      }
      failIfConfigured();
      if (options.failure === FakeFailure.CreateConflict) {
        createStoreProduct(input);
        return { kind: "unknown_outcome", reason: GELATO_CREATE_AMBIGUOUS_REASON };
      }
      const created = cloneProduct(createStoreProduct(input));
      if (options.failure === FakeFailure.StoreCreateWithoutVariants) created.variants = [];
      return { kind: "created", product: created };
    },
    async getStoreProduct(productId: string): Promise<PodStoreProduct> {
      failIfConfigured();
      const found = storeProduct(productId);
      if (pendingAdvance.delete(productId)) {
        found.status = PodStoreProductStatus.Active;
      }
      return cloneProduct(found);
    },
    async findStoreProductByTag(tag: string): Promise<PodStoreLookup> {
      failIfConfigured();
      if (options.failure === FakeFailure.SearchRateLimited) {
        throw new PodError(PodErrorCode.RateLimited, 429);
      }
      if (options.failure === FakeFailure.StoreListTagIgnored) {
        return { kind: PodLookupKind.Inconclusive, reason: GELATO_STORE_LIST_INCONCLUSIVE_REASON };
      }
      const matches = [...storeProducts.values()].filter((product) => product.tags.includes(tag));
      if (matches.length > 1 || options.failure === FakeFailure.StoreMultipleProducts) {
        throw new PodError(PodErrorCode.MultipleProducts, 200);
      }
      const [match] = matches;
      if (match) return { kind: PodLookupKind.Found, product: cloneProduct(match) };
      if (!options.searchFilterConfirmed) {
        return { kind: PodLookupKind.Inconclusive, reason: GELATO_STORE_LIST_INCONCLUSIVE_REASON };
      }
      return { kind: PodLookupKind.NoneConfirmed };
    },
    async updateStoreProduct(
      productId: string,
      patch: PodStoreUpdateInput,
    ): Promise<PodStoreProduct> {
      failIfConfigured();
      const found = storeProduct(productId);
      const correlation = found.tags.filter((tag) => tag.startsWith(GELATO_CORRELATION_TAG_PREFIX));
      found.title = patch.title;
      found.descriptionHtml = patch.descriptionHtml;
      found.tags = [...new Set([...patch.tags, ...correlation])];
      found.updatedAt = now().toISOString();
      return cloneProduct(found);
    },
    async publishStoreProduct(
      productId: string,
      _options: PodStorePublishOptions,
    ): Promise<PodStoreProduct> {
      failIfConfigured();
      const found = storeProduct(productId);
      if (options.failure === FakeFailure.StorePublishError) {
        found.status = PodStoreProductStatus.PublishingError;
        found.publishingErrorCode = "store_blocked";
      } else if (options.failure === FakeFailure.StorePublishQueued) {
        found.status = PodStoreProductStatus.Publishing;
        pendingAdvance.add(productId);
      } else {
        found.status = PodStoreProductStatus.Active;
      }
      return cloneProduct(found);
    },
    async disconnectStoreProduct(productId: string): Promise<PodStoreProduct> {
      failIfConfigured();
      const found = storeProduct(productId);
      found.variants = found.variants.map((variant) => ({
        ...variant,
        connection: PodStoreConnection.NotConnected,
      }));
      return cloneProduct(found);
    },
    async deleteStoreProduct(productId: string): Promise<PodStoreDeleteResult> {
      failIfConfigured();
      storeProduct(productId);
      if (options.failure === FakeFailure.StoreDeleteNotApplied) {
        return { kind: "not_applied", reason: GELATO_DELETE_NOT_APPLIED_REASON };
      }
      if (options.failure === FakeFailure.StoreDeleteQueued) {
        queuedDeletes.set(productId, FAKE_QUEUED_DELETE_READS);
        return { kind: "pending" };
      }
      storeProducts.delete(productId);
      return { kind: "deleted" };
    },
    async createOrder(input: PodOrderInput): Promise<PodCreateOrderResult> {
      if (options.failure === FakeFailure.CreateLostResponse) {
        storeOrder(input);
        return {
          kind: "unknown_outcome",
          referenceId: input.referenceId,
          reason: PodErrorCode.Timeout,
        };
      }
      failIfConfigured();
      assertValidOrderInput(input);
      if (options.failure === FakeFailure.CreateConflict) {
        storeOrder(input);
        return {
          kind: "unknown_outcome",
          referenceId: input.referenceId,
          reason: GELATO_CREATE_AMBIGUOUS_REASON,
        };
      }
      return { kind: "created", order: storeOrder(input) };
    },
    async getOrder(externalId: string): Promise<PodOrder> {
      failIfConfigured();
      return byExternalId(externalId);
    },
    validateOrderInput(input: PodOrderInput): void {
      assertValidOrderInput(input);
    },
    async findOrderByReference(referenceId: string): Promise<PodReferenceLookup> {
      failIfConfigured();
      if (options.failure === FakeFailure.SearchRateLimited) {
        throw new PodError(PodErrorCode.RateLimited, 429);
      }
      if (options.failure === FakeFailure.MultipleOrders) {
        throw new PodError(PodErrorCode.MultipleOrders, 200);
      }
      const found = orders.get(referenceId);
      if (found) return { kind: PodLookupKind.Found, order: found };
      if (options.failure === FakeFailure.SearchFilterIgnored || !options.searchFilterConfirmed) {
        return { kind: PodLookupKind.Inconclusive, reason: GELATO_SEARCH_INCONCLUSIVE_REASON };
      }
      return { kind: PodLookupKind.NoneConfirmed };
    },
    async cancelOrder(externalId: string): Promise<PodOrder> {
      failIfConfigured();
      const found = byExternalId(externalId);
      if (found.status !== PodOrderStatus.Created && found.status !== PodOrderStatus.Passed) {
        throw new PodError(PodErrorCode.InvalidRequest, 409);
      }
      const canceled = { ...found, status: PodOrderStatus.Canceled };
      orders.set(found.referenceId, canceled);
      return canceled;
    },
    async getProduct(productUid: string): Promise<PodProduct> {
      failIfConfigured();
      const found = fixture(productUid);
      return {
        productUid,
        title: found.title,
        details: found,
        dimensionsMm: { widthMm: found.widthMm, heightMm: found.heightMm },
        orientation: found.orientation,
        attributes: { ...found.attributes },
        supportedCountries: [...found.countries],
        notSupportedCountries: [...found.notSupportedCountries],
        isStockable: found.isStockable,
      };
    },
    async searchProducts(input: PodProductSearchInput): Promise<PodProduct[]> {
      failIfConfigured();
      if (input.catalogUid !== FAKE_CATALOG_UID) throw new PodError(PodErrorCode.NotFound, 404);
      const matches = Object.keys(FAKE_PRODUCTS).filter((uid) =>
        Object.entries(input.attributeFilters).every(([name, values]) =>
          values.includes(fixture(uid).attributes[name] ?? ""),
        ),
      );
      const limited = input.limit === undefined ? matches : matches.slice(0, input.limit);
      return Promise.all(limited.map((uid) => this.getProduct(uid)));
    },
    async getRegionAvailability(productUids: string[]): Promise<PodProductAvailability[]> {
      failIfConfigured();
      if (productUids.length < 1 || productUids.length > FAKE_AVAILABILITY_MAX) {
        throw new PodError(PodErrorCode.InvalidRequest, 400);
      }
      return productUids.map((productUid) => {
        const stock = FAKE_STOCK[productUid];
        const status = FAKE_PRODUCTS[productUid]
          ? PodStockStatus.NonStockable
          : PodStockStatus.NotSupported;
        return {
          productUid,
          regions: stock
            ? stock.map((item) => ({ ...item }))
            : [{ regionUid: "EU", status, replenishmentDate: null }],
        };
      });
    },
    async listDestinations(productUid: string): Promise<string[]> {
      failIfConfigured();
      return [...fixture(productUid).countries];
    },
    async quote(input: PodQuoteInput): Promise<PodQuote[]> {
      failIfConfigured();
      if (input.items.length === 0) throw new PodError(PodErrorCode.InvalidRequest, 400);
      let itemsCents = 0;
      const itemCostsCents: Record<string, number> = {};
      for (const [index, item] of input.items.entries()) {
        const found = fixture(item.productUid);
        if (!found.countries.includes(input.shipTo.country)) {
          throw new PodError(PodErrorCode.InvalidRequest, 422);
        }
        if (!Number.isInteger(item.quantity) || item.quantity < 1) {
          throw new PodError(PodErrorCode.InvalidRequest, 400);
        }
        itemsCents += found.unitCents * item.quantity;
        itemCostsCents[quoteItemReference(index)] = found.unitCents * item.quantity;
      }
      const validUntil = new Date(now().getTime() + FAKE_QUOTE_TTL_MS).toISOString();
      const itemIds = input.items.map((_, index) => quoteItemReference(index));
      const groups =
        options.splitQuotes && itemIds.length > 1
          ? [itemIds.slice(0, 1), itemIds.slice(1)]
          : [itemIds];
      return groups.flatMap((groupIds, groupIndex) =>
        FAKE_SHIPMENTS.map((shipment) => ({
          quoteRef: `fake-quote-${groupIndex + 1}`,
          groupIndex,
          itemReferenceIds: groupIds,
          shipmentMethodUid: shipment.method,
          itemsCents,
          itemCostsCents,
          shippingCents: shipment.cents,
          priceCents: itemsCents + shipment.cents,
          currency: input.currency,
          minDeliveryDays: shipment.minDays,
          maxDeliveryDays: shipment.maxDays,
          validUntil,
          confidence: PodQuoteConfidence.Confirmed,
          unconfirmedReasons: [],
          details: null,
        })),
      );
    },
  };
}
