import {
  CRITERION_CODES,
  CRITERION_NOT_APPLICABLE_CODES,
  CriterionStatus,
  MarketState,
  SELLING_MARKET_STATES,
  type CriterionCode,
} from "@/lib/shared/markets/types";

const { Closed, Waitlist, Pilot, Open, Paused } = MarketState;

export const MARKET_TRANSITIONS: Record<MarketState, readonly MarketState[]> = {
  [Closed]: [Waitlist, Pilot, Paused],
  [Waitlist]: [Closed, Pilot, Paused],
  [Pilot]: [Open, Paused, Closed],
  [Open]: [Paused, Closed],
  [Paused]: [Pilot, Open, Closed],
};

export function isTransitionAllowed(from: MarketState, to: MarketState): boolean {
  return MARKET_TRANSITIONS[from].includes(to);
}

export function isSellingState(state: MarketState): boolean {
  return SELLING_MARKET_STATES.includes(state);
}

export function transitionNeedsCriteria(to: MarketState): boolean {
  return isSellingState(to);
}

export type CriterionInput = { code: CriterionCode; status: CriterionStatus };

export function isCriterionStatusAllowed(code: CriterionCode, status: CriterionStatus): boolean {
  return status !== CriterionStatus.NotApplicable || CRITERION_NOT_APPLICABLE_CODES.includes(code);
}

export function unmetCriteria(criteria: readonly CriterionInput[]): CriterionCode[] {
  const cleared = new Set(
    criteria
      .filter(
        (item) =>
          item.status === CriterionStatus.Met ||
          (item.status === CriterionStatus.NotApplicable &&
            isCriterionStatusAllowed(item.code, item.status)),
      )
      .map((item) => item.code),
  );
  return CRITERION_CODES.filter((code) => !cleared.has(code));
}

export const GATE_FIELDS = [
  "currency",
  "default_locale",
  "locales",
  "offers",
  "tax_mode",
  "duty_mode",
  "shipping_mode",
  "min_margin_kind",
  "min_margin_value",
  "weekly_order_cap",
  "payment_methods",
] as const;

export function isGateLocked(state: MarketState): boolean {
  return isSellingState(state);
}

export function patchTouchesGate(patchKeys: readonly string[]): boolean {
  return patchKeys.some((key) => (GATE_FIELDS as readonly string[]).includes(key));
}

export function canEditMarket(state: MarketState, patchKeys: readonly string[]): boolean {
  return !isGateLocked(state) || !patchTouchesGate(patchKeys);
}

export function canSetCriterionStatus(state: MarketState, status: CriterionStatus): boolean {
  return !isGateLocked(state) || status !== CriterionStatus.Pending;
}

export type TransitionVerdict =
  { ok: true } | { ok: false; error: "market_transition_invalid" | "market_criteria_unmet" };

export function checkTransition(
  from: MarketState,
  to: MarketState,
  criteria: readonly CriterionInput[],
  everSelling = true,
): TransitionVerdict {
  if (!isTransitionAllowed(from, to)) return { ok: false, error: "market_transition_invalid" };
  if (from === Paused && to === Open && !everSelling) {
    return { ok: false, error: "market_transition_invalid" };
  }
  if (transitionNeedsCriteria(to) && unmetCriteria(criteria).length > 0) {
    return { ok: false, error: "market_criteria_unmet" };
  }
  return { ok: true };
}
