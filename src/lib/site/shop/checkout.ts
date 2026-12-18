import { composeRecipientName } from "@/lib/shared/address/recipient-rules";
import { logError } from "@/lib/shared/logger";
import { SHOP_CAP_REACHED_MESSAGE } from "@/lib/shared/markets/quote-types";
import { PaymentErrorCode, isPaymentError } from "@/lib/shared/payments/errors";
import {
  ExpireSessionOutcome,
  expireProviderSession,
  SHOP_EXPIRE_STALE_JOB_KIND,
  STALE_RETRY_DELAY_MS,
} from "@/lib/shared/payments/expire-session";
import type { PaymentGateway } from "@/lib/shared/payments/gateway";
import { PaymentSessionState } from "@/lib/shared/payments/records";
import { STRIPE_MIN_SESSION_LIFETIME_MS } from "@/lib/shared/payments/stripe/endpoints";
import { GatewayReferenceKind, SessionStatus } from "@/lib/shared/payments/types";
import { fail, parseOutput, type Failure, type Result } from "@/lib/shared/server-utils";
import { CheckoutState } from "@/lib/shared/shop/types";
import {
  ServiceRpc,
  type ServiceRpcArgs,
  type ServiceRpcName,
} from "@/lib/shared/supabase/service.server";
import { CHECKOUT_PARAM } from "@/lib/site/shop/shop-paths";
import {
  ATTEMPT_EXPIRED_DIAGNOSTIC,
  CheckoutBeginStatus,
  checkoutBeginSchema,
  type CheckoutSnapshot,
  type CheckoutStart,
} from "@/lib/site/shop/checkout-types";

export const CHECKOUT_UNAVAILABLE_MESSAGE = "Indisponível no momento. Tente novamente mais tarde.";
export const CHECKOUT_CAP_MESSAGE = SHOP_CAP_REACHED_MESSAGE;
export const CHECKOUT_GATEWAY_MESSAGE =
  "Não foi possível abrir o pagamento agora. O seu carrinho foi mantido: tente de novo em instantes.";
export const CHECKOUT_LATE_MESSAGE =
  "Esta tentativa de pagamento está perto de expirar. Volte ao carrinho e comece uma nova.";
export const CHECKOUT_SHIPPING_LABEL = "Frete";

const LOG_TAG = "shop_checkout";
const EXPIRED_KEY = "checkout_expired";
const STRIPE_CHECKOUT_HOST = "checkout.stripe.com";
const AWAITING_ORDER_STATE = "awaiting_payment";
const MINUTE_MS = 60_000;
export const CHECKOUT_MAX_LIFETIME_MINUTES = 1435;
const AWAITING_METHODS: readonly string[] = ["card", "apple_pay", "google_pay"];

const USABLE_STATES: readonly CheckoutState[] = [
  CheckoutState.Created,
  CheckoutState.AwaitingPayment,
];
const SETTLED_STATES: readonly CheckoutState[] = [
  CheckoutState.Processing,
  CheckoutState.Paid,
  CheckoutState.Review,
];
const USABLE_SESSIONS: readonly PaymentSessionState[] = [
  PaymentSessionState.Created,
  PaymentSessionState.Open,
];

export type CheckoutRpc = (name: ServiceRpcName, args: ServiceRpcArgs) => Promise<unknown>;

export type CheckoutDeps = {
  rpc: CheckoutRpc;
  gateway: PaymentGateway;
  now: () => Date;
  successUrl: string;
  cancelUrl: string;
  redirectHost?: string;
};

export type CheckoutRequest = {
  sessionHash: string;
  tokenHash: string;
  revision: number;
  idem: string;
  ipHash: string | null;
  input: CheckoutStart;
};

export type CheckoutOutcome =
  Result<{ checkoutId: string; url: string | null }> | (Failure & { diagnostic: string });

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : CHECKOUT_UNAVAILABLE_MESSAGE;

export const CheckoutDiagnostic = {
  GatewayConfig: "gateway_config",
  SiteUrl: "site_url_invalid",
  GatewayFailed: "gateway_failed",
  NotRedirectable: "session_not_redirectable",
  AttachFailed: "attach_failed",
  SnapshotUnusable: "snapshot_unusable",
} as const;

const unavailable = (message: string, diagnostic?: string): CheckoutOutcome =>
  diagnostic === undefined
    ? { ok: false, code: "unavailable", message }
    : { ok: false, code: "unavailable", message, diagnostic };

const linesCents = (snapshot: CheckoutSnapshot) =>
  snapshot.lines.reduce((sum, line) => sum + line.unitCents * line.quantity, 0);

export const isCheckoutUrl = (value: string, host: string) => {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === host;
  } catch {
    return false;
  }
};

export const snapshotIsConsistent = (snapshot: CheckoutSnapshot) => {
  const taxCharged = snapshot.taxIncluded ? 0 : snapshot.taxCents;
  return (
    taxCharged === 0 &&
    linesCents(snapshot) === snapshot.subtotalCents &&
    snapshot.subtotalCents + snapshot.shippingCents === snapshot.totalCents
  );
};

const isUsable = (snapshot: CheckoutSnapshot) =>
  USABLE_STATES.includes(snapshot.state) && USABLE_SESSIONS.includes(snapshot.sessionState);

const begin = async (deps: CheckoutDeps, request: CheckoutRequest) => {
  const { input } = request;
  try {
    const raw = await deps.rpc(ServiceRpc.ShopCheckoutBeginAccount, {
      p_session_hash: request.sessionHash,
      p_token_hash: request.tokenHash,
      p_revision: request.revision,
      p_idem: request.idem,
      p_ship_to: { ...input.shipTo, name: composeRecipientName(input.shipTo) },
      p_customer: {
        name: composeRecipientName(input.shipTo),
        ...(input.customer.phone ? { phone: input.customer.phone } : {}),
      },
      p_terms_version: input.termsVersionId,
      p_terms_accepted: input.termsAccepted,
      p_ip_hash: request.ipHash,
      ...(input.shipment
        ? {
            p_shipment_method: input.shipment.method,
            p_expected_shipping_cents: input.shipment.expectedShippingCents,
          }
        : {}),
    });
    return parseOutput(checkoutBeginSchema, raw, CHECKOUT_UNAVAILABLE_MESSAGE);
  } catch (error) {
    const message = errorMessage(error);
    const failure = fail({ message }, CHECKOUT_UNAVAILABLE_MESSAGE);
    return message.includes(EXPIRED_KEY)
      ? { ...failure, diagnostic: ATTEMPT_EXPIRED_DIAGNOSTIC }
      : failure;
  }
};

const attach = (deps: CheckoutDeps, checkoutId: string, args: ServiceRpcArgs) =>
  deps.rpc(ServiceRpc.ShopCheckoutAttach, { p_checkout: checkoutId, ...args });

const markRejected = async (deps: CheckoutDeps, checkoutId: string) => {
  try {
    await attach(deps, checkoutId, { p_failed: true });
  } catch {
    logError(LOG_TAG, "mark_failed");
  }
};

const isDefinitiveRejection = (error: unknown) =>
  isPaymentError(error) &&
  error.code !== PaymentErrorCode.IdempotencyConflict &&
  !error.outcomeUnknown &&
  !error.retryable;

const scheduleStaleRetry = async (deps: CheckoutDeps, externalIds: readonly string[]) => {
  try {
    await deps.rpc(ServiceRpc.JobsEnqueue, {
      p_kind: SHOP_EXPIRE_STALE_JOB_KIND,
      p_dedupe_key: `${SHOP_EXPIRE_STALE_JOB_KIND}:${[...externalIds].sort().join(",")}`,
      p_payload: { externalIds },
      p_run_at: new Date(deps.now().getTime() + STALE_RETRY_DELAY_MS).toISOString(),
    });
  } catch {
    logError(LOG_TAG, "expire_stale_not_scheduled");
  }
};

const expireStale = async (deps: CheckoutDeps, externalIds: readonly string[]) => {
  const failed: string[] = [];
  for (const externalId of externalIds) {
    const outcome = await expireProviderSession(deps.gateway, externalId);
    if (outcome === ExpireSessionOutcome.Failed) failed.push(externalId);
    if (outcome === ExpireSessionOutcome.Complete) logError(LOG_TAG, "expire_stale_complete");
  }
  if (failed.length === 0) return;
  logError(LOG_TAG, "expire_stale_failed");
  await scheduleStaleRetry(deps, failed);
};

const sessionExpiry = (deps: CheckoutDeps, snapshot: CheckoutSnapshot) => {
  const ceiling = deps.now().getTime() + CHECKOUT_MAX_LIFETIME_MINUTES * MINUTE_MS;
  return new Date(Math.min(new Date(snapshot.expiresAt).getTime(), ceiling));
};

const methodsFor = (snapshot: CheckoutSnapshot) =>
  snapshot.orderState === AWAITING_ORDER_STATE
    ? snapshot.allowedMethods.filter((method) => AWAITING_METHODS.includes(method))
    : snapshot.allowedMethods;

const awaitingSuccessUrl = (deps: CheckoutDeps, snapshot: CheckoutSnapshot) => {
  if (snapshot.orderState !== AWAITING_ORDER_STATE) return deps.successUrl;
  const url = new URL(deps.successUrl);
  url.searchParams.set(CHECKOUT_PARAM, snapshot.checkoutId);
  return url.toString();
};

const openSession = (
  deps: CheckoutDeps,
  snapshot: CheckoutSnapshot,
  allowedMethods: readonly string[],
) => {
  const shipping = snapshot.shippingCents;
  return deps.gateway.createCheckoutSession({
    reference: { kind: GatewayReferenceKind.Checkout, id: snapshot.sessionId },
    idempotencyKey: snapshot.sessionIdempotencyKey,
    currency: snapshot.currency,
    lines: snapshot.lines.map((line) => ({
      name: line.name,
      unitAmountCents: line.unitCents,
      quantity: line.quantity,
    })),
    shipping: shipping > 0 ? { name: CHECKOUT_SHIPPING_LABEL, amountCents: shipping } : null,
    customerEmail: snapshot.customerEmail,
    allowedMethods: [...allowedMethods],
    locale: snapshot.locale,
    expiresAt: sessionExpiry(deps, snapshot),
    ...(snapshot.orderState === AWAITING_ORDER_STATE ? { checkoutId: snapshot.checkoutId } : {}),
    successUrl: awaitingSuccessUrl(deps, snapshot),
    cancelUrl: deps.cancelUrl,
  });
};

export const runCheckout = async (
  deps: CheckoutDeps,
  request: CheckoutRequest,
): Promise<CheckoutOutcome> => {
  const begun = await begin(deps, request);
  if (!begun.ok) return begun;
  if (begun.value.status === CheckoutBeginStatus.CapReached) {
    return unavailable(CHECKOUT_CAP_MESSAGE);
  }
  const snapshot = begun.value;
  await expireStale(deps, snapshot.staleExternalIds);
  if (SETTLED_STATES.includes(snapshot.state) && snapshotIsConsistent(snapshot)) {
    return { ok: true, checkoutId: snapshot.checkoutId, url: null };
  }
  if (!isUsable(snapshot) || !snapshotIsConsistent(snapshot)) {
    logError(LOG_TAG, "snapshot_unusable");
    return unavailable(CHECKOUT_UNAVAILABLE_MESSAGE, CheckoutDiagnostic.SnapshotUnusable);
  }

  return openCheckoutSession(deps, snapshot);
};

export const openCheckoutSession = async (
  deps: CheckoutDeps,
  snapshot: CheckoutSnapshot,
): Promise<CheckoutOutcome> => {
  const remaining = new Date(snapshot.expiresAt).getTime() - deps.now().getTime();
  if (remaining < STRIPE_MIN_SESSION_LIFETIME_MS) {
    return unavailable(CHECKOUT_LATE_MESSAGE, ATTEMPT_EXPIRED_DIAGNOSTIC);
  }

  const allowedMethods = methodsFor(snapshot);
  if (allowedMethods.length === 0) {
    return unavailable(CHECKOUT_UNAVAILABLE_MESSAGE, CheckoutDiagnostic.SnapshotUnusable);
  }
  let session: Awaited<ReturnType<typeof openSession>>;
  try {
    session = await openSession(deps, snapshot, allowedMethods);
  } catch (error) {
    const code = isPaymentError(error) ? error.code : CheckoutDiagnostic.GatewayFailed;
    logError(LOG_TAG, code);
    if (isDefinitiveRejection(error)) await markRejected(deps, snapshot.checkoutId);
    return unavailable(CHECKOUT_GATEWAY_MESSAGE, `${CheckoutDiagnostic.GatewayFailed}:${code}`);
  }
  const redirectable =
    session.status === SessionStatus.Open &&
    isCheckoutUrl(session.url, deps.redirectHost ?? STRIPE_CHECKOUT_HOST);
  if (!redirectable) {
    return unavailable(CHECKOUT_GATEWAY_MESSAGE, CheckoutDiagnostic.NotRedirectable);
  }

  try {
    await attach(deps, snapshot.checkoutId, { p_external_id: session.externalId });
  } catch (error) {
    logError(LOG_TAG, "attach_failed");
    return {
      ...fail({ message: errorMessage(error) }, CHECKOUT_GATEWAY_MESSAGE),
      diagnostic: CheckoutDiagnostic.AttachFailed,
    };
  }
  return { ok: true, checkoutId: snapshot.checkoutId, url: session.url };
};
