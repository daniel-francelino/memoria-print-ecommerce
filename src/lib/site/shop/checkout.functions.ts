import { createServerFn } from "@tanstack/react-start";
import { getRequestUrl } from "@tanstack/react-start/server";
import {
  inspectStripeEnv,
  resolveExpectedLivemode,
} from "@/lib/shared/payments/stripe/environment";
import { createStripeGateway } from "@/lib/shared/payments/stripe/stripe-gateway";
import { denied } from "@/lib/shared/server-utils";
import { readProcessEnv, serviceRpc } from "@/lib/shared/supabase/service.server";
import { readAccountToken } from "@/lib/site/shop/account/account-cookie";
import { byteaOf, clientIp, isSameOrigin, sha256Hex } from "@/lib/site/shop/cart-cookie";
import { accountRequired } from "@/lib/site/shop/cart-claim";
import { claimForSession } from "@/lib/site/shop/cart-claim.server";
import {
  CHECKOUT_GATEWAY_MESSAGE,
  CheckoutDiagnostic,
  runCheckout,
  type CheckoutOutcome,
} from "@/lib/site/shop/checkout";
import { prepareCheckout } from "@/lib/site/shop/checkout-start";
import { checkoutStartSchema } from "@/lib/site/shop/checkout-types";
import { hashIp } from "@/lib/site/shop/ip-hash";
import { bagPath, thanksPath } from "@/lib/shared/content/store-paths";
import { PAYMENT_NOT_COMPLETED, PAYMENT_PARAM } from "@/lib/site/shop/shop-paths";
import { allowed } from "@/lib/site/shop/rate-limit";

const SITE_URL_ENV = "SITE_URL";
const IS_PROD = import.meta.env.PROD;
const cancelQuery = `?${PAYMENT_PARAM}=${PAYMENT_NOT_COMPLETED}`;
const TOO_MANY_MESSAGE = "Muitas tentativas. Aguarde um instante e tente de novo.";
const MINUTE = "1 minute";
const CHECKOUT_PER_IP = 10;
const CHECKOUT_PER_ACCOUNT = 8;
const CHECKOUT_PER_CART = 5;

const tooMany: CheckoutOutcome = { ok: false, code: "unavailable", message: TOO_MANY_MESSAGE };

const buildGateway = () => {
  try {
    return createStripeGateway({ secretKey: resolveExpectedLivemode(readProcessEnv).secretKey });
  } catch {
    return null;
  }
};

const configDiagnostic = (gatewayReady: boolean): string => {
  if (gatewayReady) return CheckoutDiagnostic.SiteUrl;
  const inspected = inspectStripeEnv(readProcessEnv);
  return `${CheckoutDiagnostic.GatewayConfig}:${"issue" in inspected ? inspected.issue : "init_failed"}`;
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

export const startCheckout = createServerFn({ method: "POST" })
  .validator(checkoutStartSchema)
  .handler(async ({ data }): Promise<CheckoutOutcome> => {
    if (!isSameOrigin()) return denied;
    const ip = clientIp();
    if (!ip) return denied;
    const sessionToken = readAccountToken();
    if (!sessionToken) return accountRequired;

    const ipHash = await hashIp(ip);
    if (!ipHash) return denied;
    if (!(await allowed(`checkout:ip:${ipHash}`, CHECKOUT_PER_IP, MINUTE))) return tooMany;

    const prepared = await prepareCheckout(
      {
        sessionToken,
        claim: claimForSession,
        hash: sha256Hex,
        toBytea: byteaOf,
        allowAccount: (sessionHashHex) =>
          allowed(`checkout:acct:${sessionHashHex}`, CHECKOUT_PER_ACCOUNT, MINUTE),
        allowCart: (cartKeyHex) =>
          allowed(`checkout:cart:${cartKeyHex}`, CHECKOUT_PER_CART, MINUTE),
      },
      { data, ipHashHex: ipHash },
    );
    if (!prepared.ok) return prepared;
    const gateway = buildGateway();
    const origin = siteOrigin();
    if (!gateway || !origin) {
      return {
        ok: false,
        code: "unavailable",
        message: CHECKOUT_GATEWAY_MESSAGE,
        diagnostic: configDiagnostic(Boolean(gateway)),
      };
    }

    return runCheckout(
      {
        rpc: (name, args) => serviceRpc(name, args),
        gateway,
        now: () => new Date(),
        successUrl: `${origin}${thanksPath(data.language)}`,
        cancelUrl: `${origin}${bagPath(data.language)}${cancelQuery}`,
      },
      prepared.request,
    );
  });
