import { PodError, PodErrorCode } from "@/lib/shared/pod/errors";
import type { PodProvider } from "@/lib/shared/pod/provider";
import type { PodProduct, PodQuote, PodQuoteInput } from "@/lib/shared/pod/types";

export type FakeFailure = "client_error" | "server_error" | "malformed" | "timeout";

export type FakePodOptions = {
  failure?: FakeFailure;
  now?: () => Date;
};

export const FAKE_PILOT_COUNTRY = "PT";
export const FAKE_QUOTE_TTL_MS = 15 * 60 * 1000;

type FakeProductFixture = {
  title: string;
  unitCents: number;
  countries: string[];
};

export const FAKE_PRODUCTS: Readonly<Record<string, FakeProductFixture>> = {
  "fake-frame-30x40": { title: "Framed print 30x40", unitCents: 2400, countries: ["PT", "BR"] },
  "fake-poster-50x70": { title: "Poster 50x70", unitCents: 1500, countries: ["PT"] },
};

const FAKE_SHIPMENTS = [
  { method: "fake-standard", cents: 500, minDays: 5, maxDays: 8 },
  { method: "fake-express", cents: 1200, minDays: 2, maxDays: 3 },
];

export function createFakePodProvider(options: FakePodOptions = {}): PodProvider {
  const now = options.now ?? (() => new Date(0));

  function failIfConfigured() {
    if (options.failure === "client_error") throw new PodError(PodErrorCode.InvalidRequest, 400);
    if (options.failure === "server_error") throw new PodError(PodErrorCode.Unavailable, 503);
    if (options.failure === "timeout") throw new PodError(PodErrorCode.Timeout);
    if (options.failure === "malformed") throw new PodError(PodErrorCode.UnexpectedResponse, 200);
  }

  function fixture(productUid: string): FakeProductFixture {
    const found = FAKE_PRODUCTS[productUid];
    if (!found) throw new PodError(PodErrorCode.NotFound, 404);
    return found;
  }

  return {
    provider: "gelato",
    async getProduct(productUid: string): Promise<PodProduct> {
      failIfConfigured();
      const found = fixture(productUid);
      return { productUid, title: found.title, details: found };
    },
    async listDestinations(productUid: string): Promise<string[]> {
      failIfConfigured();
      return [...fixture(productUid).countries];
    },
    async quote(input: PodQuoteInput): Promise<PodQuote[]> {
      failIfConfigured();
      if (input.items.length === 0) throw new PodError(PodErrorCode.InvalidRequest, 400);
      let itemsCents = 0;
      for (const item of input.items) {
        const found = fixture(item.productUid);
        if (!found.countries.includes(input.shipTo.country)) {
          throw new PodError(PodErrorCode.InvalidRequest, 422);
        }
        if (!Number.isInteger(item.quantity) || item.quantity < 1) {
          throw new PodError(PodErrorCode.InvalidRequest, 400);
        }
        itemsCents += found.unitCents * item.quantity;
      }
      const validUntil = new Date(now().getTime() + FAKE_QUOTE_TTL_MS).toISOString();
      return FAKE_SHIPMENTS.map((shipment) => ({
        quoteRef: "fake-quote-1",
        groupIndex: 0,
        shipmentMethodUid: shipment.method,
        itemsCents,
        shippingCents: shipment.cents,
        priceCents: itemsCents + shipment.cents,
        currency: input.currency,
        minDeliveryDays: shipment.minDays,
        maxDeliveryDays: shipment.maxDays,
        validUntil,
        details: null,
      }));
    },
  };
}
