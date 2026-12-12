import { PodError, PodErrorCode } from "@/lib/shared/pod/errors";
import { createGelatoPodProvider } from "@/lib/shared/pod/gelato/gelato-provider.server";
import type { PodProvider } from "@/lib/shared/pod/provider";
import type { PodQuote, PodQuoteInput } from "@/lib/shared/pod/types";
import { readProcessEnv } from "@/lib/shared/supabase/service.server";
import { SHIPPING_PROVIDER_TIMEOUT_MS } from "@/lib/site/shop/shipping-quote-types";

export const SHIPPING_GELATO_KEY_ENV = "GELATO_API_KEY";
const GELATO_PROVIDER_CODE = "gelato";

const buildProvider = (code: string): PodProvider => {
  const apiKey = readProcessEnv(SHIPPING_GELATO_KEY_ENV);
  if (code !== GELATO_PROVIDER_CODE || !apiKey) throw new PodError(PodErrorCode.Auth);
  return createGelatoPodProvider({ apiKey, timeoutMs: SHIPPING_PROVIDER_TIMEOUT_MS });
};

export const quoteWithProvider = (code: string, input: PodQuoteInput): Promise<PodQuote[]> =>
  Promise.resolve().then(() => buildProvider(code).quote(input));
