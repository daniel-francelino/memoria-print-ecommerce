import { logError } from "@/lib/shared/logger";
import { isPaymentError } from "@/lib/shared/payments/errors";
import type { PaymentGateway } from "@/lib/shared/payments/gateway";
import { STRIPE_MIN_SESSION_LIFETIME_MS } from "@/lib/shared/payments/stripe/endpoints";
import { GatewayReferenceKind, SessionStatus } from "@/lib/shared/payments/types";
import { fail, parseOutput, type Result } from "@/lib/shared/server-utils";
import {
  ServiceRpc,
  type ServiceRpcArgs,
  type ServiceRpcName,
} from "@/lib/shared/supabase/service.server";
import { customLinkSessionSchema } from "./custom-link-types";

export const CUSTOM_LINK_UNAVAILABLE_MESSAGE =
  "Não foi possível gerar o link de pagamento agora. Tente de novo em instantes.";
export const CUSTOM_LINK_LATE_MESSAGE =
  "O link está perto de expirar. Gere um novo link para o cliente.";
export const CUSTOM_LINK_EXPIRE_MESSAGE =
  "Não foi possível invalidar o link anterior. Nenhum link novo foi entregue: tente de novo em instantes.";
export const CUSTOM_LINK_LINE_PREFIX = "Encomenda personalizada";

const LOG_TAG = "custom_order_link";
const STRIPE_CHECKOUT_HOST = "checkout.stripe.com";

export type CustomLinkDeps = {
  rpc: (name: ServiceRpcName, args: ServiceRpcArgs) => Promise<unknown>;
  gateway: PaymentGateway;
  now: () => Date;
  successUrl: string;
  cancelUrl: string;
  redirectHost?: string;
};

export type CustomLinkRequest = { orderId: string; actorId: string; idem: string };

const isHttpsHost = (value: string, host: string) => {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === host;
  } catch {
    return false;
  }
};

const expireSuperseded = async (deps: CustomLinkDeps, externalId: string | null | undefined) => {
  if (!externalId) return true;
  try {
    await deps.gateway.expireSession(externalId, `expire:${externalId}`);
    return true;
  } catch {
    logError(LOG_TAG, "expire_superseded_failed");
    return false;
  }
};

export const runCustomOrderLink = async (
  deps: CustomLinkDeps,
  request: CustomLinkRequest,
): Promise<Result<{ url: string; amountCents: number; currency: string; expiresAt: string }>> => {
  const raw = await deps.rpc(ServiceRpc.CustomOrderLinkPrepare, {
    p_order: request.orderId,
    p_idem: request.idem,
    p_actor: request.actorId,
  });
  const parsed = parseOutput(customLinkSessionSchema, raw, CUSTOM_LINK_UNAVAILABLE_MESSAGE);
  if (!parsed.ok) return parsed;
  const session = parsed.value;

  if (!(await expireSuperseded(deps, session.superseded_external_id))) {
    return fail({ message: CUSTOM_LINK_EXPIRE_MESSAGE }, CUSTOM_LINK_EXPIRE_MESSAGE);
  }

  const expiresAt = new Date(session.expires_at);
  if (expiresAt.getTime() - deps.now().getTime() < STRIPE_MIN_SESSION_LIFETIME_MS) {
    return fail({ message: CUSTOM_LINK_LATE_MESSAGE }, CUSTOM_LINK_LATE_MESSAGE);
  }

  let opened: Awaited<ReturnType<PaymentGateway["createCheckoutSession"]>>;
  try {
    opened = await deps.gateway.createCheckoutSession({
      reference: { kind: GatewayReferenceKind.Receivable, id: session.session_id },
      idempotencyKey: request.idem,
      currency: session.currency,
      lines: [
        {
          name: `${CUSTOM_LINK_LINE_PREFIX} ${session.order_number}`,
          unitAmountCents: session.amount_cents,
          quantity: 1,
        },
      ],
      shipping: null,
      customerEmail: session.customer_email,
      allowedMethods: [],
      locale: session.language,
      expiresAt,
      successUrl: deps.successUrl,
      cancelUrl: deps.cancelUrl,
    });
  } catch (error) {
    logError(LOG_TAG, isPaymentError(error) ? error.code : "gateway_failed");
    return fail({ message: CUSTOM_LINK_UNAVAILABLE_MESSAGE }, CUSTOM_LINK_UNAVAILABLE_MESSAGE);
  }

  const redirectable =
    opened.status === SessionStatus.Open &&
    isHttpsHost(opened.url, deps.redirectHost ?? STRIPE_CHECKOUT_HOST);
  if (!redirectable) {
    return fail({ message: CUSTOM_LINK_UNAVAILABLE_MESSAGE }, CUSTOM_LINK_UNAVAILABLE_MESSAGE);
  }

  try {
    await deps.rpc(ServiceRpc.PaymentSessionAttach, {
      p_session: session.session_id,
      p_external_id: opened.externalId,
    });
  } catch (error) {
    logError(LOG_TAG, "attach_failed");
    return fail(error instanceof Error ? error : { message: "" }, CUSTOM_LINK_UNAVAILABLE_MESSAGE);
  }
  return {
    ok: true,
    url: opened.url,
    amountCents: session.amount_cents,
    currency: session.currency,
    expiresAt: session.expires_at,
  };
};
