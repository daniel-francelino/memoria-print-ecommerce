import { createServerFn } from "@tanstack/react-start";
import { denied } from "@/lib/shared/server-utils";
import { serviceRpc } from "@/lib/shared/supabase/service.server";
import { readAccountToken } from "@/lib/site/shop/account/account-cookie";
import { byteaOf, clientIp, isSameOrigin, sha256Hex } from "@/lib/site/shop/cart-cookie";
import { accountRequired } from "@/lib/site/shop/cart-claim";
import { claimForSession } from "@/lib/site/shop/cart-claim.server";
import {
  CHECKOUT_GATEWAY_MESSAGE,
  runCheckout,
  type CheckoutOutcome,
} from "@/lib/site/shop/checkout";
import { prepareCheckout } from "@/lib/site/shop/checkout-start";
import { buildGateway, configDiagnostic, siteOrigin } from "@/lib/site/shop/checkout-env.server";
import { checkoutStartSchema } from "@/lib/site/shop/checkout-types";
import { hashIp } from "@/lib/site/shop/ip-hash";
import { bagPath, thanksPath } from "@/lib/shared/content/store-paths";
import { PAYMENT_NOT_COMPLETED, PAYMENT_PARAM } from "@/lib/site/shop/shop-paths";
import { allowed } from "@/lib/site/shop/rate-limit";

const cancelQuery = `?${PAYMENT_PARAM}=${PAYMENT_NOT_COMPLETED}`;
const TOO_MANY_MESSAGE = "Muitas tentativas. Aguarde um instante e tente de novo.";
const MINUTE = "1 minute";
const CHECKOUT_PER_IP = 10;
const CHECKOUT_PER_ACCOUNT = 8;
const CHECKOUT_PER_CART = 5;

const tooMany: CheckoutOutcome = { ok: false, code: "unavailable", message: TOO_MANY_MESSAGE };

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
