import { createServerFn } from "@tanstack/react-start";
import { denied } from "@/lib/shared/server-utils";
import { serviceRpc } from "@/lib/shared/supabase/service.server";
import { clientIp, isSameOrigin, readCartToken } from "@/lib/site/shop/cart-cookie";
import { hashOf } from "@/lib/site/shop/cart-core.server";
import { hashIp } from "@/lib/site/shop/ip-hash";
import { allowed } from "@/lib/site/shop/rate-limit";
import { runShippingQuote, type ShippingQuoteOutcome } from "@/lib/site/shop/shipping-quote";
import { quoteWithProvider } from "@/lib/site/shop/shipping-quote-provider.server";
import {
  SHIPPING_QUOTE_TIMEOUT_MS,
  shippingQuoteInputSchema,
} from "@/lib/site/shop/shipping-quote-types";

const TOO_MANY_MESSAGE = "Muitas tentativas. Aguarde um instante e tente de novo.";
const CART_NOT_FOUND = "cart_not_found";
const MINUTE = "1 minute";
const QUOTE_PER_IP = 20;
const QUOTE_PER_CART = 8;

const tooMany: ShippingQuoteOutcome = { ok: false, code: "unavailable", message: TOO_MANY_MESSAGE };

export const getShippingQuote = createServerFn({ method: "POST" })
  .validator(shippingQuoteInputSchema)
  .handler(async ({ data }): Promise<ShippingQuoteOutcome> => {
    if (!isSameOrigin()) return denied;
    const ip = clientIp();
    if (!ip) return denied;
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
      },
      { tokenHash, input: data },
    );
  });
