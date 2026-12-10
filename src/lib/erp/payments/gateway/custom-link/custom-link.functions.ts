import { createServerFn } from "@tanstack/react-start";
import { getRequestUrl } from "@tanstack/react-start/server";
import { Action } from "@/lib/shared/auth/actions";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { thanksPath } from "@/lib/shared/content/store-paths";
import { DEFAULT_SHOP_LANGUAGE } from "@/lib/site/shop/shop-texts";
import { logError } from "@/lib/shared/logger";
import { resolveExpectedLivemode } from "@/lib/shared/payments/stripe/environment";
import { createStripeGateway } from "@/lib/shared/payments/stripe/stripe-gateway";
import { denied, fail, type Result } from "@/lib/shared/server-utils";
import { readProcessEnv, serviceRpc } from "@/lib/shared/supabase/service.server";
import { CUSTOM_LINK_UNAVAILABLE_MESSAGE, runCustomOrderLink } from "./custom-link";
import { customAttachInput, customLinkInput } from "./custom-link-types";

const SITE_URL_ENV = "SITE_URL";
const IS_PROD = import.meta.env.PROD;
const SUCCESS_PATH = thanksPath(DEFAULT_SHOP_LANGUAGE);
const CANCEL_PATH = "/";
const ATTACH_ERROR = "Não foi possível vincular a encomenda ao pedido.";

const siteOrigin = (): string | null => {
  const configured = readProcessEnv(SITE_URL_ENV);
  if (!configured) return IS_PROD ? null : getRequestUrl().origin;
  try {
    return new URL(configured).origin;
  } catch {
    return null;
  }
};

const buildGateway = () => {
  try {
    return createStripeGateway({ secretKey: resolveExpectedLivemode(readProcessEnv).secretKey });
  } catch {
    return null;
  }
};

export const createCustomOrderLink = createServerFn({ method: "POST" })
  .validator(customLinkInput)
  .handler(
    async ({
      data,
    }): Promise<
      Result<{ url: string; amountCents: number; currency: string; expiresAt: string }>
    > => {
      const caller = await requireActionServer(Action.Payments.Gateway);
      if (!caller) return denied;
      const gateway = buildGateway();
      const origin = siteOrigin();
      if (!gateway || !origin) return fail({ message: "" }, CUSTOM_LINK_UNAVAILABLE_MESSAGE);
      try {
        return await runCustomOrderLink(
          {
            rpc: (name, args) => serviceRpc(name, args),
            gateway,
            now: () => new Date(),
            successUrl: `${origin}${SUCCESS_PATH}`,
            cancelUrl: `${origin}${CANCEL_PATH}`,
          },
          {
            orderId: data.orderId,
            actorId: caller.userId,
            idem: `custom-link:${data.orderId}:${data.attemptId}`,
          },
        );
      } catch (error) {
        logError("custom order link failed", error instanceof Error ? error.name : "unknown");
        return fail(
          error instanceof Error ? error : { message: "" },
          CUSTOM_LINK_UNAVAILABLE_MESSAGE,
        );
      }
    },
  );

export const attachCustomRequestOrder = createServerFn({ method: "POST" })
  .validator(customAttachInput)
  .handler(async ({ data }): Promise<Result<{ orderId: string }>> => {
    const caller = await requireActionServer(Action.Site.Requests);
    if (!caller) return denied;
    const { data: orderId, error } = await caller.supabase.rpc("custom_request_attach_order", {
      p_request: data.requestId,
      p_order: data.orderId,
      p_version: data.version,
    });
    if (error) return fail(error, ATTACH_ERROR);
    return { ok: true, orderId };
  });
