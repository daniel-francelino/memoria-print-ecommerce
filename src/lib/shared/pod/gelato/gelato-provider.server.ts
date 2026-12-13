import { logError } from "@/lib/shared/logger";
import { PodError, PodErrorCode, podErrorFromStatus } from "@/lib/shared/pod/errors";
import {
  GELATO_API_KEY_HEADER,
  GELATO_AVAILABILITY_MAX_PRODUCTS,
  GELATO_REGION_AVAILABILITY_PATH,
  GELATO_CATALOG_SEARCH_PATH,
  GELATO_CATALOG_UID_PLACEHOLDER,
  GELATO_SEARCH_PRODUCTS_MAX,
  GELATO_DEFAULT_TIMEOUT_MS,
  GELATO_DELETE_FAILURE_BODY,
  GELATO_ECOMMERCE_BASE_URL,
  GELATO_LIST_ORDER_DIRECTION,
  GELATO_LIST_ORDER_FIELD,
  GELATO_PATH_ID_PATTERN,
  GELATO_PRODUCT_ID_PLACEHOLDER,
  GELATO_STORE_CREATE_FROM_TEMPLATE_PATH,
  GELATO_STORE_DISCONNECT_PATH,
  GELATO_STORE_ID_PLACEHOLDER,
  GELATO_STORE_LIST_MAX_PAGES,
  GELATO_STORE_LIST_PAGE_SIZE,
  GELATO_STORE_PRODUCT_PATH,
  GELATO_STORE_PRODUCTS_PATH,
  GELATO_STORE_PUBLISH_PATH,
  GELATO_TEMPLATE_ID_PLACEHOLDER,
  GELATO_TEMPLATE_PATH,
  GELATO_ORDER_BASE_URL,
  GELATO_ORDER_CANCEL_PATH,
  GELATO_ORDER_PATH,
  GELATO_ORDER_SEARCH_PATH,
  GELATO_ORDERS_PATH,
  GELATO_PRODUCT_BASE_URL,
  GELATO_PRODUCT_PATH,
  GELATO_QUOTE_PATH,
  GELATO_READ_DEADLINE_MS,
  GELATO_READ_MAX_ATTEMPTS,
  GELATO_RETRY_DELAY_MS,
  GELATO_SEARCH_LIMIT,
  GELATO_ORDER_ID_PLACEHOLDER,
} from "@/lib/shared/pod/gelato/endpoints";
import {
  GELATO_CREATE_AMBIGUOUS_REASON,
  GELATO_CREATE_AMBIGUOUS_STATUSES,
  GELATO_DELETE_NOT_APPLIED_REASON,
  GELATO_SEARCH_EMPTY_REASON,
  GELATO_SEARCH_INCONCLUSIVE_REASON,
  GELATO_SEARCH_REFERENCE_FIELD,
  GELATO_STORE_LIST_INCONCLUSIVE_REASON,
  GELATO_STORE_LIST_TRUNCATED_REASON,
  GELATO_STORE_LIST_UNPARSABLE_REASON,
  GELATO_STORE_UNEXPECTED_CREATE_REASON,
  GelatoUnconfirmed,
} from "@/lib/shared/pod/gelato/unconfirmed";
import {
  assertSupportedCurrency,
  assertValidOrderInput,
  buildCreateFromTemplateRequest,
  buildOrderRequest,
  buildQuoteRequest,
  buildUpdateBody,
  mapOrder,
  mapStoreProduct,
  mapTemplate,
  storeProductTags,
  mapProduct,
  mapRegionStatus,
  mapQuoteResponse,
} from "@/lib/shared/pod/gelato/mapping";
import {
  gelatoAvailabilityResponseSchema,
  gelatoOrderSchema,
  gelatoOrderSearchSchema,
  gelatoProductAvailabilitySchema,
  gelatoProductSchema,
  gelatoProductSearchSchema,
  gelatoQuoteResponseSchema,
  gelatoRegionAvailabilitySchema,
  gelatoStoreProductListSchema,
  gelatoStoreProductSchema,
  gelatoTemplateSchema,
  type GelatoStoreProduct,
} from "@/lib/shared/pod/gelato/schemas";
import type { PodProvider } from "@/lib/shared/pod/provider";
import {
  PodLookupKind,
  PodOrderStatus,
  type PodCreateOrderResult,
  type PodOrder,
  type PodOrderInput,
  type PodProduct,
  type PodProductAvailability,
  type PodProductSearchInput,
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

export type GelatoFetch = (input: string, init: RequestInit) => Promise<Response>;

export type GelatoConfig = {
  apiKey: string;
  storeId?: string;
  updateConfirmed?: boolean;
  fetch?: GelatoFetch;
  now?: () => Date;
  timeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
};

const CREATE_DEFINITE_FAILURES: ReadonlySet<PodErrorCode> = new Set([
  PodErrorCode.InvalidRequest,
  PodErrorCode.Auth,
]);

const STORE_CREATE_DEFINITE_FAILURES: ReadonlySet<PodErrorCode> = new Set([
  ...CREATE_DEFINITE_FAILURES,
  PodErrorCode.NotFound,
  PodErrorCode.RateLimited,
]);

const isAmbiguousCreateRejection = (error: PodError) =>
  error.code === PodErrorCode.InvalidRequest &&
  error.status !== null &&
  GELATO_CREATE_AMBIGUOUS_STATUSES.has(error.status);

export function createGelatoPodProvider(config: GelatoConfig): PodProvider {
  const send: GelatoFetch = config.fetch ?? ((input, init) => fetch(input, init));
  const now = config.now ?? (() => new Date());
  const timeoutMs = config.timeoutMs ?? GELATO_DEFAULT_TIMEOUT_MS;
  const sleep = config.sleep ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));

  async function exchange(
    url: string,
    init: RequestInit,
  ): Promise<{ status: number; text: string }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const timedOut = (error: unknown) =>
      controller.signal.aborted || (error instanceof Error && error.name === "AbortError");
    try {
      let response: Response;
      try {
        response = await send(url, {
          ...init,
          signal: controller.signal,
          headers: {
            [GELATO_API_KEY_HEADER]: config.apiKey,
            "Content-Type": "application/json",
          },
        });
      } catch (error) {
        throw new PodError(timedOut(error) ? PodErrorCode.Timeout : PodErrorCode.Network);
      }
      if (!response.ok) throw podErrorFromStatus(response.status);
      try {
        return { status: response.status, text: await response.text() };
      } catch (error) {
        if (timedOut(error)) throw new PodError(PodErrorCode.Timeout);
        throw new PodError(PodErrorCode.UnexpectedResponse, response.status);
      }
    } finally {
      clearTimeout(timer);
    }
  }

  async function request(url: string, init: RequestInit): Promise<unknown> {
    const { status, text } = await exchange(url, init);
    try {
      return text.length === 0 ? null : JSON.parse(text);
    } catch {
      throw new PodError(PodErrorCode.UnexpectedResponse, status);
    }
  }

  async function idempotentRequest(url: string, init: RequestInit): Promise<unknown> {
    let attempt = 1;
    const startedAt = now().getTime();
    for (;;) {
      try {
        return await request(url, init);
      } catch (error) {
        const canRetry = error instanceof PodError && error.retryable;
        const delay = GELATO_RETRY_DELAY_MS * attempt;
        const withinDeadline = now().getTime() - startedAt + delay < GELATO_READ_DEADLINE_MS;
        if (!canRetry || attempt >= GELATO_READ_MAX_ATTEMPTS || !withinDeadline) throw error;
        await sleep(delay);
        attempt += 1;
      }
    }
  }

  function orderUrl(template: string, externalId: string): string {
    return `${GELATO_ORDER_BASE_URL}${template.replace(GELATO_ORDER_ID_PLACEHOLDER, encodeURIComponent(externalId))}`;
  }

  function pathId(value: string): string {
    if (!GELATO_PATH_ID_PATTERN.test(value)) throw new PodError(PodErrorCode.InvalidRequest);
    return encodeURIComponent(value);
  }

  function storeId(): string {
    if (!config.storeId || !GELATO_PATH_ID_PATTERN.test(config.storeId)) {
      throw new PodError(PodErrorCode.NotConfigured);
    }
    return encodeURIComponent(config.storeId);
  }

  function templateUrl(templateId: string): string {
    return `${GELATO_ECOMMERCE_BASE_URL}${GELATO_TEMPLATE_PATH.replace(GELATO_TEMPLATE_ID_PLACEHOLDER, pathId(templateId))}`;
  }

  function storeUrl(path: string, productId?: string): string {
    const withStore = path.replace(GELATO_STORE_ID_PLACEHOLDER, storeId());
    const resolved =
      productId === undefined
        ? withStore
        : withStore.replace(GELATO_PRODUCT_ID_PLACEHOLDER, pathId(productId));
    return `${GELATO_ECOMMERCE_BASE_URL}${resolved}`;
  }

  function parseStoreProductRaw(body: unknown): GelatoStoreProduct {
    const parsed = gelatoStoreProductSchema.safeParse(body);
    if (!parsed.success) throw new PodError(PodErrorCode.UnexpectedResponse, 200);
    return parsed.data;
  }

  function parseStoreProduct(body: unknown): PodStoreProduct {
    return mapStoreProduct(parseStoreProductRaw(body));
  }

  async function readStoreProduct(productId: string): Promise<GelatoStoreProduct> {
    const body = await idempotentRequest(storeUrl(GELATO_STORE_PRODUCT_PATH, productId), {
      method: "GET",
    });
    return parseStoreProductRaw(body);
  }

  async function storeProductIsGone(productId: string): Promise<boolean> {
    try {
      await readStoreProduct(productId);
      return false;
    } catch (error) {
      if (error instanceof PodError && error.code === PodErrorCode.NotFound) return true;
      throw error;
    }
  }

  function listPageUrl(offset: number): string {
    const query = new URLSearchParams({
      order: GELATO_LIST_ORDER_DIRECTION,
      orderBy: GELATO_LIST_ORDER_FIELD,
      offset: String(offset),
      limit: String(GELATO_STORE_LIST_PAGE_SIZE),
    });
    return `${storeUrl(GELATO_STORE_PRODUCTS_PATH)}?${query.toString()}`;
  }

  function parseOrder(body: unknown): PodOrder {
    const parsed = gelatoOrderSchema.safeParse(body);
    if (!parsed.success) throw new PodError(PodErrorCode.UnexpectedResponse, 200);
    return mapOrder(parsed.data);
  }

  return {
    provider: "gelato",
    validateOrderInput(input: PodOrderInput): void {
      assertValidOrderInput(input);
    },
    async createOrder(input: PodOrderInput): Promise<PodCreateOrderResult> {
      const currency = assertValidOrderInput(input);
      try {
        const body = await request(`${GELATO_ORDER_BASE_URL}${GELATO_ORDERS_PATH}`, {
          method: "POST",
          body: JSON.stringify(buildOrderRequest({ ...input, currency })),
        });
        return { kind: "created", order: parseOrder(body) };
      } catch (error) {
        if (error instanceof PodError && isAmbiguousCreateRejection(error)) {
          return {
            kind: "unknown_outcome",
            referenceId: input.referenceId,
            reason: GELATO_CREATE_AMBIGUOUS_REASON,
          };
        }
        if (error instanceof PodError && !CREATE_DEFINITE_FAILURES.has(error.code)) {
          return { kind: "unknown_outcome", referenceId: input.referenceId, reason: error.code };
        }
        throw error;
      }
    },
    async getOrder(externalId: string): Promise<PodOrder> {
      const body = await idempotentRequest(orderUrl(GELATO_ORDER_PATH, externalId), {
        method: "GET",
      });
      return parseOrder(body);
    },
    async findOrderByReference(referenceId: string): Promise<PodReferenceLookup> {
      const body = await idempotentRequest(`${GELATO_ORDER_BASE_URL}${GELATO_ORDER_SEARCH_PATH}`, {
        method: "POST",
        body: JSON.stringify({
          [GELATO_SEARCH_REFERENCE_FIELD]: [referenceId],
          limit: GELATO_SEARCH_LIMIT,
        }),
      });
      const parsed = gelatoOrderSearchSchema.safeParse(body);
      if (!parsed.success) throw new PodError(PodErrorCode.UnexpectedResponse, 200);
      const matches = parsed.data.orders.filter((order) => order.orderReferenceId === referenceId);
      if (matches.length > 1) throw new PodError(PodErrorCode.MultipleOrders, 200);
      const [match] = matches;
      if (match) return { kind: PodLookupKind.Found, order: mapOrder(match) };
      if (!GelatoUnconfirmed.SearchReferenceFilter) {
        return { kind: PodLookupKind.Inconclusive, reason: GELATO_SEARCH_INCONCLUSIVE_REASON };
      }
      if (parsed.data.orders.length > 0) {
        return { kind: PodLookupKind.Inconclusive, reason: GELATO_SEARCH_EMPTY_REASON };
      }
      return { kind: PodLookupKind.NoneConfirmed };
    },
    async cancelOrder(externalId: string): Promise<PodOrder> {
      try {
        await request(orderUrl(GELATO_ORDER_CANCEL_PATH, externalId), { method: "POST" });
      } catch (error) {
        const current = await this.getOrder(externalId);
        if (current.status === PodOrderStatus.Canceled) return current;
        throw error;
      }
      const body = await idempotentRequest(orderUrl(GELATO_ORDER_PATH, externalId), {
        method: "GET",
      });
      return parseOrder(body);
    },
    async getProduct(productUid: string): Promise<PodProduct> {
      const path = GELATO_PRODUCT_PATH.replace("{productUid}", encodeURIComponent(productUid));
      const body = await request(`${GELATO_PRODUCT_BASE_URL}${path}`, { method: "GET" });
      const parsed = gelatoProductSchema.safeParse(body);
      if (!parsed.success) throw new PodError(PodErrorCode.UnexpectedResponse, 200);
      return mapProduct(parsed.data);
    },
    async getRegionAvailability(productUids: string[]): Promise<PodProductAvailability[]> {
      const unique = [...new Set(productUids)];
      if (unique.length < 1 || unique.length > GELATO_AVAILABILITY_MAX_PRODUCTS) {
        throw new PodError(PodErrorCode.InvalidRequest);
      }
      const body = await idempotentRequest(
        `${GELATO_PRODUCT_BASE_URL}${GELATO_REGION_AVAILABILITY_PATH}`,
        { method: "POST", body: JSON.stringify({ products: unique }) },
      );
      const parsed = gelatoAvailabilityResponseSchema.safeParse(body);
      if (!parsed.success) throw new PodError(PodErrorCode.UnexpectedResponse, 200);
      const result: PodProductAvailability[] = [];
      for (const item of parsed.data.productsAvailability) {
        const product = gelatoProductAvailabilitySchema.safeParse(item);
        if (!product.success) continue;
        const regions = product.data.availability.flatMap((entry) => {
          const region = gelatoRegionAvailabilitySchema.safeParse(entry);
          if (!region.success) return [];
          return [
            {
              regionUid: region.data.stockRegionUid,
              status: mapRegionStatus(region.data.status),
              replenishmentDate: region.data.replenishmentDate ?? null,
            },
          ];
        });
        result.push({ productUid: product.data.productUid, regions });
      }
      return result;
    },
    async searchProducts(input: PodProductSearchInput): Promise<PodProduct[]> {
      const path = GELATO_CATALOG_SEARCH_PATH.replace(
        GELATO_CATALOG_UID_PLACEHOLDER,
        encodeURIComponent(input.catalogUid),
      );
      const limit = Math.min(
        Math.max(input.limit ?? GELATO_SEARCH_PRODUCTS_MAX, 1),
        GELATO_SEARCH_PRODUCTS_MAX,
      );
      const body = await idempotentRequest(`${GELATO_PRODUCT_BASE_URL}${path}`, {
        method: "POST",
        body: JSON.stringify({ attributeFilters: input.attributeFilters, limit, offset: 0 }),
      });
      const parsed = gelatoProductSearchSchema.safeParse(body);
      if (!parsed.success) throw new PodError(PodErrorCode.UnexpectedResponse, 200);
      const products: PodProduct[] = [];
      for (const item of parsed.data.products) {
        const product = gelatoProductSchema.safeParse(item);
        if (product.success) products.push(mapProduct(product.data));
      }
      return products;
    },
    async quote(input: PodQuoteInput): Promise<PodQuote[]> {
      const currency = assertSupportedCurrency(input.currency);
      const startedAt = now();
      const body = await request(`${GELATO_ORDER_BASE_URL}${GELATO_QUOTE_PATH}`, {
        method: "POST",
        body: JSON.stringify(buildQuoteRequest({ ...input, currency })),
      });
      const parsed = gelatoQuoteResponseSchema.safeParse(body);
      if (!parsed.success) throw new PodError(PodErrorCode.UnexpectedResponse, 200);
      return mapQuoteResponse(parsed.data, currency, startedAt, input.shipTo);
    },
    async getTemplate(templateId: string): Promise<PodTemplate> {
      const body = await idempotentRequest(templateUrl(templateId), { method: "GET" });
      const parsed = gelatoTemplateSchema.safeParse(body);
      if (!parsed.success) throw new PodError(PodErrorCode.UnexpectedResponse, 200);
      return mapTemplate(parsed.data);
    },
    async createStoreProductFromTemplate(
      input: PodStoreCreateInput,
    ): Promise<PodStoreCreateResult> {
      pathId(input.templateId);
      const url = storeUrl(GELATO_STORE_CREATE_FROM_TEMPLATE_PATH);
      const payload = JSON.stringify(buildCreateFromTemplateRequest(input));
      try {
        const body = await request(url, { method: "POST", body: payload });
        const parsed = gelatoStoreProductSchema.safeParse(body);
        if (!parsed.success) {
          return { kind: "unknown_outcome", reason: GELATO_STORE_UNEXPECTED_CREATE_REASON };
        }
        return { kind: "created", product: mapStoreProduct(parsed.data) };
      } catch (error) {
        if (error instanceof PodError && isAmbiguousCreateRejection(error)) {
          return { kind: "unknown_outcome", reason: GELATO_CREATE_AMBIGUOUS_REASON };
        }
        if (error instanceof PodError && !STORE_CREATE_DEFINITE_FAILURES.has(error.code)) {
          return { kind: "unknown_outcome", reason: error.code };
        }
        throw error;
      }
    },
    async getStoreProduct(productId: string): Promise<PodStoreProduct> {
      return mapStoreProduct(await readStoreProduct(productId));
    },
    async findStoreProductByTag(tag: string): Promise<PodStoreLookup> {
      const matches = new Map<string, PodStoreProduct>();
      let exhausted = false;
      let unparsable = 0;
      for (let page = 0; page < GELATO_STORE_LIST_MAX_PAGES; page += 1) {
        const body = await idempotentRequest(listPageUrl(page * GELATO_STORE_LIST_PAGE_SIZE), {
          method: "GET",
        });
        const parsed = gelatoStoreProductListSchema.safeParse(body);
        if (!parsed.success) throw new PodError(PodErrorCode.UnexpectedResponse, 200);
        for (const item of parsed.data.products) {
          const product = gelatoStoreProductSchema.safeParse(item);
          if (!product.success) {
            unparsable += 1;
            continue;
          }
          if (storeProductTags(product.data).includes(tag)) {
            matches.set(product.data.id, mapStoreProduct(product.data));
          }
        }
        if (parsed.data.products.length < GELATO_STORE_LIST_PAGE_SIZE) {
          exhausted = page === 0 || GelatoUnconfirmed.StoreListQueryStringPaging;
          break;
        }
      }
      if (unparsable > 0) logError(GELATO_STORE_LIST_UNPARSABLE_REASON, unparsable);
      if (matches.size > 1) throw new PodError(PodErrorCode.MultipleProducts, 200);
      const [match] = matches.values();
      if (match) return { kind: PodLookupKind.Found, product: match };
      if (unparsable > 0) {
        return { kind: PodLookupKind.Inconclusive, reason: GELATO_STORE_LIST_UNPARSABLE_REASON };
      }
      if (!GelatoUnconfirmed.StoreListTagFilter) {
        return { kind: PodLookupKind.Inconclusive, reason: GELATO_STORE_LIST_INCONCLUSIVE_REASON };
      }
      if (!exhausted) {
        return { kind: PodLookupKind.Inconclusive, reason: GELATO_STORE_LIST_TRUNCATED_REASON };
      }
      return { kind: PodLookupKind.NoneConfirmed };
    },
    async updateStoreProduct(
      productId: string,
      patch: PodStoreUpdateInput,
    ): Promise<PodStoreProduct> {
      if (!(config.updateConfirmed ?? GelatoUnconfirmed.StoreUpdateKeepsVariants)) {
        throw new PodError(PodErrorCode.NotConfigured);
      }
      const current = await readStoreProduct(productId);
      const body = await request(storeUrl(GELATO_STORE_PRODUCT_PATH, productId), {
        method: "PUT",
        body: JSON.stringify(buildUpdateBody(current, patch)),
      });
      return parseStoreProduct(body);
    },
    async publishStoreProduct(
      productId: string,
      options: PodStorePublishOptions,
    ): Promise<PodStoreProduct> {
      const body = await request(storeUrl(GELATO_STORE_PUBLISH_PATH, productId), {
        method: "POST",
        body: JSON.stringify({ isVisibleInTheOnlineStore: options.visible }),
      });
      return parseStoreProduct(body);
    },
    async disconnectStoreProduct(productId: string): Promise<PodStoreProduct> {
      const body = await request(storeUrl(GELATO_STORE_DISCONNECT_PATH, productId), {
        method: "POST",
      });
      return parseStoreProduct(body);
    },
    async deleteStoreProduct(productId: string): Promise<PodStoreDeleteResult> {
      const url = storeUrl(GELATO_STORE_PRODUCT_PATH, productId);
      let text: string;
      try {
        text = (await exchange(url, { method: "DELETE" })).text;
      } catch (error) {
        if (await storeProductIsGone(productId).catch(() => false)) return { kind: "deleted" };
        throw error;
      }
      if (text.includes(GELATO_DELETE_FAILURE_BODY)) {
        return { kind: "not_applied", reason: GELATO_DELETE_NOT_APPLIED_REASON };
      }
      return (await storeProductIsGone(productId)) ? { kind: "deleted" } : { kind: "pending" };
    },
  };
}
