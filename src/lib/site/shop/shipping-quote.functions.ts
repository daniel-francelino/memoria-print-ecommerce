import { createServerFn } from "@tanstack/react-start";
import { denied } from "@/lib/shared/server-utils";
import { readAccountToken } from "@/lib/site/shop/account/account-cookie";
import { runAccountSession } from "@/lib/site/shop/account/account";
import { buildDeps } from "@/lib/site/shop/account/account-server.server";
import { accountRequired } from "@/lib/site/shop/cart-claim";
import { serviceRpc } from "@/lib/shared/supabase/service.server";
import { clientIp, isSameOrigin, readCartToken } from "@/lib/site/shop/cart-cookie";
import { hashOf } from "@/lib/site/shop/cart-core.server";
import { hashIp } from "@/lib/site/shop/ip-hash";
import { allowed } from "@/lib/site/shop/rate-limit";
import { runShippingQuote, type ShippingQuoteOutcome } from "@/lib/site/shop/shipping-quote";
import { createShippingQuoteCache } from "@/lib/site/shop/shipping-quote-cache";
import { quoteWithProvider } from "@/lib/site/shop/shipping-quote-provider.server";
import {
  SHIPPING_QUOTE_CACHE_MAX_ENTRIES,
  SHIPPING_QUOTE_CACHE_TTL_MS,
  SHIPPING_QUOTE_TIMEOUT_MS,
  shippingQuoteInputSchema,
} from "@/lib/site/shop/shipping-quote-types";

const TOO_MANY_MESSAGE = "Muitas tentativas. Aguarde um instante e tente de novo.";
const CART_NOT_FOUND = "cart_not_found";
const MINUTE = "1 minute";
const QUOTE_PER_IP = 20;
const QUOTE_PER_CART = 8;

const quoteCache = createShippingQuoteCache({
  ttlMs: SHIPPING_QUOTE_CACHE_TTL_MS,
  maxEntries: SHIPPING_QUOTE_CACHE_MAX_ENTRIES,
});

const tooMany: ShippingQuoteOutcome = { ok: false, code: "unavailable", message: TOO_MANY_MESSAGE };

const accountEmailOf = async (token: string): Promise<string | undefined> => {
  const { view } = await runAccountSession(buildDeps(), token);
  return view.signedIn ? view.email : undefined;
};

export const getShippingQuote = createServerFn({ method: "POST" })
  .validator(shippingQuoteInputSchema)
  .handler(async ({ data }): Promise<ShippingQuoteOutcome> => {
    if (!isSameOrigin()) return denied;
    const ip = clientIp();
    if (!ip) return denied;
    const accountToken = readAccountToken();
    if (!accountToken) return accountRequired;
    const token = readCartToken();
    if (!token) return { ok: false, code: "not_found", message: CART_NOT_FOUND };
    const ipHash = await hashIp(ip);
    if (!ipHash) return denied;
    if (!(await allowed(`shipquote:ip:${ipHash}`, QUOTE_PER_IP, MINUTE))) return tooMany;
    const tokenHash = await hashOf(token);
    if (!(await allowed(`shipquote:cart:${tokenHash}`, QUOTE_PER_CART, MINUTE))) return tooMany;
    return runShippingQuote(
      {
        rpc: (name, args) => serviceRpc(name, args),
        quote: quoteWithProvider,
        timeoutMs: SHIPPING_QUOTE_TIMEOUT_MS,
        cache: quoteCache,
      },
      { tokenHash, input: data, email: await accountEmailOf(accountToken) },
    );
  });
