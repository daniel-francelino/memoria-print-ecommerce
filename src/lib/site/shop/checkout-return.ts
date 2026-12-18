import { UnpaidPhase, type UnpaidOrderItem } from "@/lib/site/shop/account/unpaid-orders-types";

export const CHECKOUT_POLL_INTERVAL_MS = 3000;
export const CHECKOUT_POLL_WINDOW_MS = 60_000;

export const ReturnView = {
  Checking: "checking",
  Paid: "paid",
  Slow: "slow",
  Review: "review",
  Failed: "failed",
  Expired: "expired",
  Unavailable: "unavailable",
} as const;
export type ReturnView = (typeof ReturnView)[keyof typeof ReturnView];

type Phase = (typeof UnpaidPhase)[keyof typeof UnpaidPhase];

const WAITING_PHASES: readonly Phase[] = [UnpaidPhase.Awaiting, UnpaidPhase.Processing];

export const isWaitingPhase = (phase: Phase | null) =>
  phase !== null && WAITING_PHASES.includes(phase);

export const shouldKeepPolling = (phase: Phase | null, elapsedMs: number) =>
  (phase === null || isWaitingPhase(phase)) && elapsedMs < CHECKOUT_POLL_WINDOW_MS;

export const returnViewOf = (
  phase: Phase | null,
  elapsedMs: number,
  unavailable: boolean,
): ReturnView => {
  if (unavailable) return ReturnView.Unavailable;
  if (phase === UnpaidPhase.Paid) return ReturnView.Paid;
  if (phase === UnpaidPhase.Review) return ReturnView.Review;
  if (phase === UnpaidPhase.Failed) return ReturnView.Failed;
  if (phase === UnpaidPhase.Expired) return ReturnView.Expired;
  if (elapsedMs >= CHECKOUT_POLL_WINDOW_MS) return ReturnView.Slow;
  return ReturnView.Checking;
};

export const findByCheckout = (items: readonly UnpaidOrderItem[], checkoutId: string | null) =>
  checkoutId ? (items.find((item) => item.checkoutId === checkoutId) ?? null) : null;
