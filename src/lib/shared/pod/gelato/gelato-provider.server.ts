import { PodError, PodErrorCode, podErrorFromStatus } from "@/lib/shared/pod/errors";
import {
  GELATO_API_KEY_HEADER,
  GELATO_DEFAULT_TIMEOUT_MS,
  GELATO_ORDER_BASE_URL,
  GELATO_PRODUCT_BASE_URL,
  GELATO_PRODUCT_PATH,
  GELATO_QUOTE_PATH,
} from "@/lib/shared/pod/gelato/endpoints";
import {
  assertSupportedCurrency,
  buildQuoteRequest,
  mapQuoteResponse,
} from "@/lib/shared/pod/gelato/mapping";
import { gelatoProductSchema, gelatoQuoteResponseSchema } from "@/lib/shared/pod/gelato/schemas";
import type { PodProvider } from "@/lib/shared/pod/provider";
import type { PodProduct, PodQuote, PodQuoteInput } from "@/lib/shared/pod/types";

export type GelatoFetch = (input: string, init: RequestInit) => Promise<Response>;

export type GelatoConfig = {
  apiKey: string;
  fetch?: GelatoFetch;
  now?: () => Date;
  timeoutMs?: number;
};

export function createGelatoPodProvider(config: GelatoConfig): PodProvider {
  const send: GelatoFetch = config.fetch ?? ((input, init) => fetch(input, init));
  const now = config.now ?? (() => new Date());
  const timeoutMs = config.timeoutMs ?? GELATO_DEFAULT_TIMEOUT_MS;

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
      return await response.json();
    } catch {
      throw new PodError(PodErrorCode.UnexpectedResponse, response.status);
    }
  }

  return {
    provider: "gelato",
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
