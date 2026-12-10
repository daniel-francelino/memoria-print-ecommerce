import { createServerFn } from "@tanstack/react-start";
import { getRequestUrl } from "@tanstack/react-start/server";
import { resolveExpectedLivemode } from "@/lib/shared/payments/stripe/environment";
import { createStripeGateway } from "@/lib/shared/payments/stripe/stripe-gateway";
import { denied, fail, parseOutput } from "@/lib/shared/server-utils";
import { ServiceRpc, readProcessEnv, serviceRpc } from "@/lib/shared/supabase/service.server";
import {
  byteaOf,
  clientIp,
  isSameOrigin,
  readCartToken,
  sha256Hex,
} from "@/lib/site/shop/cart-cookie";
import { cartSchema } from "@/lib/site/shop/cart-types";
import {
  CHECKOUT_GATEWAY_MESSAGE,
  CHECKOUT_UNAVAILABLE_MESSAGE,
  runCheckout,
  type CheckoutOutcome,
} from "@/lib/site/shop/checkout";
import { checkoutStartSchema } from "@/lib/site/shop/checkout-types";
import { hashIp } from "@/lib/site/shop/ip-hash";
import { bagPath, thanksPath } from "@/lib/shared/content/store-paths";
import { PAYMENT_NOT_COMPLETED, PAYMENT_PARAM } from "@/lib/site/shop/shop-paths";
import { allowed } from "@/lib/site/shop/rate-limit";

const SITE_URL_ENV = "SITE_URL";
const IS_PROD = import.meta.env.PROD;
const cancelQuery = `?${PAYMENT_PARAM}=${PAYMENT_NOT_COMPLETED}`;
const CART_NOT_FOUND = "cart_not_found";
const TOO_MANY_MESSAGE = "Muitas tentativas. Aguarde um instante e tente de novo.";
const MINUTE = "1 minute";
const CHECKOUT_PER_IP = 10;
const CHECKOUT_PER_CART = 5;

const tooMany: CheckoutOutcome = { ok: false, code: "unavailable", message: TOO_MANY_MESSAGE };

const buildGateway = () => {
  try {
    return createStripeGateway({ secretKey: resolveExpectedLivemode(readProcessEnv).secretKey });
  } catch {
    return null;
  }
};

const siteOrigin = (): string | null => {
  const configured = readProcessEnv(SITE_URL_ENV);
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      return null;
    }
  }
  return IS_PROD ? null : getRequestUrl().origin;
};

const readRevision = async (tokenHash: string): Promise<number | null> => {
  try {
    const raw = await serviceRpc(ServiceRpc.ShopCartGet, { p_token_hash: tokenHash });
    const parsed = parseOutput(cartSchema, raw, CHECKOUT_UNAVAILABLE_MESSAGE);
    return parsed.ok ? parsed.value.revision : null;
  } catch {
    return null;
  }
};

export const startCheckout = createServerFn({ method: "POST" })
  .validator(checkoutStartSchema)
  .handler(async ({ data }): Promise<CheckoutOutcome> => {
    if (!isSameOrigin()) return denied;
    const ip = clientIp();
    if (!ip) return denied;
    const token = readCartToken();
    if (!token) return fail({ message: CART_NOT_FOUND });

    const ipHash = await hashIp(ip);
    if (!ipHash) return denied;
    const tokenHashHex = await sha256Hex(token);
    if (!(await allowed(`checkout:ip:${ipHash}`, CHECKOUT_PER_IP, MINUTE))) return tooMany;
    if (!(await allowed(`checkout:tok:${tokenHashHex}`, CHECKOUT_PER_CART, MINUTE))) return tooMany;

    const tokenHash = byteaOf(tokenHashHex);
    const revision = await readRevision(tokenHash);
    const gateway = buildGateway();
    const origin = siteOrigin();
    if (revision === null || !gateway || !origin) {
      return { ok: false, code: "unavailable", message: CHECKOUT_GATEWAY_MESSAGE };
    }

    return runCheckout(
      {
        rpc: (name, args) => serviceRpc(name, args),
        gateway,
        now: () => new Date(),
        successUrl: `${origin}${thanksPath(data.language)}`,
        cancelUrl: `${origin}${bagPath(data.language)}${cancelQuery}`,
      },
      {
        tokenHash,
        revision,
        idem: await sha256Hex(`${tokenHashHex}:${revision}:${data.attemptId}`),
        ipHash: byteaOf(ipHash),
        input: data,
      },
    );
  });
