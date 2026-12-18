import { isPaymentError } from "@/lib/shared/payments/errors";
import type { PaymentGateway } from "@/lib/shared/payments/gateway";
import { SessionStatus } from "@/lib/shared/payments/types";

export const SHOP_EXPIRE_STALE_JOB_KIND = "shop.expire_stale";
export const STALE_RETRY_DELAY_MS = 5 * 60 * 1000;
const NOT_FOUND_STATUS = 404;
const EXPIRE_KEY_PREFIX = "expire:";

export const ExpireSessionOutcome = {
  Expired: "expired",
  Gone: "gone",
  Complete: "complete",
  Failed: "failed",
} as const;
export type ExpireSessionOutcome = (typeof ExpireSessionOutcome)[keyof typeof ExpireSessionOutcome];

type Gateway = Pick<PaymentGateway, "retrieveSession" | "expireSession">;

const isNotFound = (error: unknown) => isPaymentError(error) && error.status === NOT_FOUND_STATUS;

const inspect = async (gateway: Gateway, externalId: string) => {
  try {
    const state = await gateway.retrieveSession(externalId);
    if (state.status === SessionStatus.Complete) return ExpireSessionOutcome.Complete;
    if (state.status === SessionStatus.Expired) return ExpireSessionOutcome.Gone;
    return null;
  } catch (error) {
    return isNotFound(error) ? ExpireSessionOutcome.Gone : ExpireSessionOutcome.Failed;
  }
};

export async function expireProviderSession(
  gateway: Gateway,
  externalId: string,
): Promise<ExpireSessionOutcome> {
  const before = await inspect(gateway, externalId);
  if (before !== null) return before;
  try {
    await gateway.expireSession(externalId, `${EXPIRE_KEY_PREFIX}${externalId}`);
    return ExpireSessionOutcome.Expired;
  } catch (error) {
    if (isNotFound(error)) return ExpireSessionOutcome.Gone;
    const after = await inspect(gateway, externalId);
    return after ?? ExpireSessionOutcome.Failed;
  }
}

export const mayCloseLocally = (outcome: ExpireSessionOutcome) =>
  outcome === ExpireSessionOutcome.Expired || outcome === ExpireSessionOutcome.Gone;
