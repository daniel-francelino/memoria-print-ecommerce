import { ExpireSessionOutcome, expireProviderSession } from "@/lib/shared/payments/expire-session";
import { PaymentSessionState } from "@/lib/shared/payments/records";
import { SessionStatus } from "@/lib/shared/payments/types";
import { notFound } from "@/lib/shared/server-utils";
import { CheckoutState } from "@/lib/shared/shop/types";
import {
  CHECKOUT_LATE_MESSAGE,
  CHECKOUT_UNAVAILABLE_MESSAGE,
  openCheckoutSession,
  snapshotIsConsistent,
  type CheckoutDeps,
  type CheckoutOutcome,
} from "@/lib/site/shop/checkout";
import type { CheckoutSnapshot } from "@/lib/site/shop/checkout-types";
import { ATTEMPT_EXPIRED_DIAGNOSTIC, checkoutSnapshotSchema } from "@/lib/site/shop/checkout-types";

export const RESUME_NOT_FOUND_MESSAGE = "Pagamento não encontrado.";
const RESTART_UNDER_MS = 31 * 60 * 1000;
const AWAITING_ORDER_STATE = "awaiting_payment";
const RESUMABLE_STATES: readonly CheckoutState[] = [
  CheckoutState.Created,
  CheckoutState.AwaitingPayment,
];
const DEAD_SESSIONS: readonly PaymentSessionState[] = [
  PaymentSessionState.Expired,
  PaymentSessionState.Failed,
  PaymentSessionState.Canceled,
];

export type ResumeDeps = CheckoutDeps & {
  loadOwned: (tokenHash: string, checkoutId: string) => Promise<unknown>;
  renewSession: (
    tokenHash: string,
    checkoutId: string,
    expectedSessionId: string,
  ) => Promise<unknown>;
};

export type ResumeRequest = { tokenHash: string; checkoutId: string };

const unavailable = (message: string, diagnostic?: string): CheckoutOutcome =>
  diagnostic === undefined
    ? { ok: false, code: "unavailable", message }
    : { ok: false, code: "unavailable", message, diagnostic };

export const resumeCheckout = async (
  deps: ResumeDeps,
  request: ResumeRequest,
): Promise<CheckoutOutcome> => {
  let owned: unknown;
  try {
    owned = await deps.loadOwned(request.tokenHash, request.checkoutId);
  } catch {
    return notFound(RESUME_NOT_FOUND_MESSAGE);
  }
  const parsed = checkoutSnapshotSchema.safeParse(owned);
  if (!parsed.success || parsed.data.checkoutId !== request.checkoutId) {
    return notFound(RESUME_NOT_FOUND_MESSAGE);
  }
  const snapshot = parsed.data;
  if (
    snapshot.orderState !== AWAITING_ORDER_STATE ||
    !RESUMABLE_STATES.includes(snapshot.state) ||
    !snapshotIsConsistent(snapshot)
  ) {
    return unavailable(CHECKOUT_UNAVAILABLE_MESSAGE);
  }
  const remaining = new Date(snapshot.expiresAt).getTime() - deps.now().getTime();
  if (remaining < RESTART_UNDER_MS) {
    return unavailable(CHECKOUT_LATE_MESSAGE, ATTEMPT_EXPIRED_DIAGNOSTIC);
  }

  const live = await previousSessionLive(deps, snapshot);
  if (live === null) return unavailable(CHECKOUT_UNAVAILABLE_MESSAGE);
  if (live) return openCheckoutSession(deps, snapshot);

  const renewed = checkoutSnapshotSchema.safeParse(
    await deps.renewSession(request.tokenHash, request.checkoutId, snapshot.sessionId),
  );
  if (!renewed.success || !sameCheckout(snapshot, renewed.data)) {
    return unavailable(CHECKOUT_UNAVAILABLE_MESSAGE);
  }
  return openCheckoutSession(deps, renewed.data);
};

const sameCheckout = (original: CheckoutSnapshot, renewed: CheckoutSnapshot) =>
  renewed.checkoutId === original.checkoutId &&
  renewed.sessionId !== original.sessionId &&
  renewed.sessionExternalId === null &&
  renewed.currency === original.currency &&
  renewed.subtotalCents === original.subtotalCents &&
  renewed.shippingCents === original.shippingCents &&
  renewed.taxCents === original.taxCents &&
  renewed.taxIncluded === original.taxIncluded &&
  renewed.totalCents === original.totalCents &&
  renewed.lines.length === original.lines.length &&
  renewed.lines.every(
    (line, index) =>
      line.name === original.lines[index]?.name &&
      line.unitCents === original.lines[index]?.unitCents &&
      line.quantity === original.lines[index]?.quantity,
  ) &&
  snapshotIsConsistent(renewed);

const providerStatus = async (deps: ResumeDeps, externalId: string) => {
  try {
    return (await deps.gateway.retrieveSession(externalId)).status;
  } catch {
    return null;
  }
};

const previousSessionLive = async (
  deps: ResumeDeps,
  snapshot: CheckoutSnapshot,
): Promise<boolean | null> => {
  const externalId = snapshot.sessionExternalId;
  if (!externalId) return !DEAD_SESSIONS.includes(snapshot.sessionState);
  const recordedLive = !DEAD_SESSIONS.includes(snapshot.sessionState);
  const status = recordedLive ? await providerStatus(deps, externalId) : null;
  if (status === SessionStatus.Complete) return null;
  return expireOutcome(deps, externalId);
};

const expireOutcome = async (deps: ResumeDeps, externalId: string): Promise<boolean | null> => {
  const outcome = await expireProviderSession(deps.gateway, externalId);
  if (outcome === ExpireSessionOutcome.Complete || outcome === ExpireSessionOutcome.Failed) {
    return null;
  }
  return false;
};
