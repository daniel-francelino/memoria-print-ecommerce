import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { SUPPORTED_LANGUAGES } from "@/lib/shared/language";
import { bagPath, thanksPath } from "@/lib/shared/content/store-paths";
import { denied } from "@/lib/shared/server-utils";
import { ServiceRpc, serviceRpc } from "@/lib/shared/supabase/service.server";
import { readAccountToken } from "@/lib/site/shop/account/account-cookie";
import { accountRequired } from "@/lib/site/shop/cart-claim";
import { byteaOf, clientIp, isSameOrigin, sha256Hex } from "@/lib/site/shop/cart-cookie";
import { CHECKOUT_GATEWAY_MESSAGE, type CheckoutOutcome } from "@/lib/site/shop/checkout";
import { buildGateway, configDiagnostic, siteOrigin } from "@/lib/site/shop/checkout-env.server";
import { resumeCheckout } from "@/lib/site/shop/checkout-resume";
import { hashIp } from "@/lib/site/shop/ip-hash";
import { allowed } from "@/lib/site/shop/rate-limit";
import { PAYMENT_NOT_COMPLETED, PAYMENT_PARAM } from "@/lib/site/shop/shop-paths";

const cancelQuery = `?${PAYMENT_PARAM}=${PAYMENT_NOT_COMPLETED}`;
const TOO_MANY_MESSAGE = "Muitas tentativas. Aguarde um instante e tente de novo.";
const MINUTE = "1 minute";
const RESUME_PER_IP = 10;
const RESUME_PER_ACCOUNT = 8;

const resumeCheckoutSchema = z.object({
  checkoutId: z.string().uuid(),
  language: z.enum(SUPPORTED_LANGUAGES),
});

export const resumeCheckoutPayment = createServerFn({ method: "POST" })
  .validator(resumeCheckoutSchema)
  .handler(async ({ data }): Promise<CheckoutOutcome> => {
    if (!isSameOrigin()) return denied;
    const ip = clientIp();
    if (!ip) return denied;
    const sessionToken = readAccountToken();
    if (!sessionToken) return accountRequired;
    const ipHash = await hashIp(ip);
    if (!ipHash) return denied;
    const tokenHash = byteaOf(await sha256Hex(sessionToken));
    const withinLimits =
      (await allowed(`resume:ip:${ipHash}`, RESUME_PER_IP, MINUTE)) &&
      (await allowed(`resume:acct:${tokenHash}`, RESUME_PER_ACCOUNT, MINUTE));
    if (!withinLimits) return { ok: false, code: "unavailable", message: TOO_MANY_MESSAGE };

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
    return resumeCheckout(
      {
        rpc: (name, args) => serviceRpc(name, args),
        gateway,
        now: () => new Date(),
        successUrl: `${origin}${thanksPath(data.language)}`,
        cancelUrl: `${origin}${bagPath(data.language)}${cancelQuery}`,
        loadOwned: (hash, checkoutId) =>
          serviceRpc(ServiceRpc.ShopCheckoutResumeLoad, {
            p_session_hash: hash,
            p_checkout: checkoutId,
          }),
        renewSession: (hash, checkoutId, expectedSessionId) =>
          serviceRpc(ServiceRpc.ShopCheckoutSessionRenew, {
            p_session_hash: hash,
            p_checkout: checkoutId,
            p_expected_session: expectedSessionId,
          }),
      },
      { tokenHash, checkoutId: data.checkoutId },
    );
  });
