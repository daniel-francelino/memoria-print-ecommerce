import { PodError, PodErrorCode, podErrorFromStatus } from "@/lib/shared/pod/errors";
import {
  GELATO_API_KEY_HEADER,
  GELATO_DEFAULT_TIMEOUT_MS,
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
  assertSupportedCurrency,
  assertValidOrderInput,
  buildOrderRequest,
  buildQuoteRequest,
  mapOrder,
  mapQuoteResponse,
} from "@/lib/shared/pod/gelato/mapping";
import {
  gelatoOrderSchema,
  gelatoOrderSearchSchema,
  gelatoProductSchema,
  gelatoQuoteResponseSchema,
} from "@/lib/shared/pod/gelato/schemas";
import type { PodProvider } from "@/lib/shared/pod/provider";
import {
  PodOrderStatus,
  type PodCreateOrderResult,
  type PodOrder,
  type PodOrderInput,
  type PodProduct,
  type PodQuote,
  type PodQuoteInput,
} from "@/lib/shared/pod/types";

export type GelatoFetch = (input: string, init: RequestInit) => Promise<Response>;

export type GelatoConfig = {
  apiKey: string;
  fetch?: GelatoFetch;
  now?: () => Date;
  timeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
};

const CREATE_DEFINITE_FAILURES: ReadonlySet<PodErrorCode> = new Set([
  PodErrorCode.InvalidRequest,
  PodErrorCode.Auth,
]);

export function createGelatoPodProvider(config: GelatoConfig): PodProvider {
  const send: GelatoFetch = config.fetch ?? ((input, init) => fetch(input, init));
  const now = config.now ?? (() => new Date());
  const timeoutMs = config.timeoutMs ?? GELATO_DEFAULT_TIMEOUT_MS;
  const sleep = config.sleep ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));

  async function request(url: string, init: RequestInit): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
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
      if (controller.signal.aborted || (error instanceof Error && error.name === "AbortError")) {
        throw new PodError(PodErrorCode.Timeout);
      }
      throw new PodError(PodErrorCode.Network);
    } finally {
      clearTimeout(timer);
    }
    if (!response.ok) throw podErrorFromStatus(response.status);
    try {
      const text = await response.text();
      return text.length === 0 ? null : JSON.parse(text);
    } catch {
      throw new PodError(PodErrorCode.UnexpectedResponse, response.status);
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

  function parseOrder(body: unknown): PodOrder {
    const parsed = gelatoOrderSchema.safeParse(body);
    if (!parsed.success) throw new PodError(PodErrorCode.UnexpectedResponse, 200);
    return mapOrder(parsed.data);
  }

  return {
    provider: "gelato",
    async createOrder(input: PodOrderInput): Promise<PodCreateOrderResult> {
      const currency = assertValidOrderInput(input);
      try {
        const body = await request(`${GELATO_ORDER_BASE_URL}${GELATO_ORDERS_PATH}`, {
          method: "POST",
          body: JSON.stringify(buildOrderRequest({ ...input, currency })),
        });
        return { kind: "created", order: parseOrder(body) };
      } catch (error) {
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
    async findOrderByReference(referenceId: string): Promise<PodOrder | null> {
      const body = await idempotentRequest(`${GELATO_ORDER_BASE_URL}${GELATO_ORDER_SEARCH_PATH}`, {
        method: "POST",
        body: JSON.stringify({ orderReferenceIds: [referenceId], limit: GELATO_SEARCH_LIMIT }),
      });
      const parsed = gelatoOrderSearchSchema.safeParse(body);
      if (!parsed.success) throw new PodError(PodErrorCode.UnexpectedResponse, 200);
      const matches = parsed.data.orders.filter((order) => order.orderReferenceId === referenceId);
      if (matches.length > 1) throw new PodError(PodErrorCode.UnexpectedResponse, 200);
      const [match] = matches;
      return match ? mapOrder(match) : null;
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
      return {
        productUid: parsed.data.productUid,
        title: parsed.data.title ?? null,
        details: parsed.data,
      };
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
      return mapQuoteResponse(parsed.data, currency, startedAt);
    },
  };
}
