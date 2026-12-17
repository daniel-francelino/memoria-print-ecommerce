import { UnpaidPhase } from "@/lib/site/shop/account/unpaid-orders-types";
import type { UnpaidPhaseKey } from "@/lib/site/shop/shop-texts";

type Phase = (typeof UnpaidPhase)[keyof typeof UnpaidPhase];

export const UNPAID_VISIBLE_PHASES: readonly Phase[] = [
  UnpaidPhase.Awaiting,
  UnpaidPhase.Processing,
  UnpaidPhase.Review,
  UnpaidPhase.Expired,
  UnpaidPhase.Failed,
];

export const unpaidPhaseKey = (phase: Phase): UnpaidPhaseKey | null =>
  phase === UnpaidPhase.Paid ? null : phase;

export const isClosedPhase = (phase: Phase) =>
  phase === UnpaidPhase.Expired || phase === UnpaidPhase.Failed;

export const showPayAction = (order: { canPay: boolean; phase: Phase }) =>
  order.canPay && (order.phase === UnpaidPhase.Awaiting || order.phase === UnpaidPhase.Failed);
