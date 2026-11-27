import { describe, expect, it } from "vitest";
import {
  canEditMarket,
  canSetCriterionStatus,
  checkTransition,
  isCriterionStatusAllowed,
  isTransitionAllowed,
  unmetCriteria,
  type CriterionInput,
} from "@/lib/shared/markets/rules";
import { CRITERION_CODES, CriterionStatus, MarketState } from "@/lib/shared/markets/types";

const all = (status: CriterionStatus): CriterionInput[] =>
  CRITERION_CODES.map((code) => ({ code, status }));

describe("market transitions", () => {
  it("refuses closed to pilot while criteria are pending", () => {
    expect(
      checkTransition(MarketState.Closed, MarketState.Pilot, all(CriterionStatus.Pending)),
    ).toEqual({ ok: false, error: "market_criteria_unmet" });
  });

  it("allows closed to pilot when every criterion is met", () => {
    expect(
      checkTransition(MarketState.Closed, MarketState.Pilot, all(CriterionStatus.Met)),
    ).toEqual({ ok: true });
  });

  it("accepts E11 as not applicable and refuses it for other criteria", () => {
    const criteria = all(CriterionStatus.Met).map((item) =>
      item.code === "E11" ? { ...item, status: CriterionStatus.NotApplicable } : item,
    );
    expect(unmetCriteria(criteria)).toEqual([]);
    expect(isCriterionStatusAllowed("E5", CriterionStatus.NotApplicable)).toBe(false);
    const wrong = all(CriterionStatus.Met).map((item) =>
      item.code === "E5" ? { ...item, status: CriterionStatus.NotApplicable } : item,
    );
    expect(unmetCriteria(wrong)).toEqual(["E5"]);
  });

  it("lists missing criteria when fewer than eleven are given", () => {
    expect(unmetCriteria([{ code: "E1", status: CriterionStatus.Met }])).toHaveLength(10);
  });

  it("refuses closed to open and same-state moves", () => {
    expect(isTransitionAllowed(MarketState.Closed, MarketState.Open)).toBe(false);
    expect(isTransitionAllowed(MarketState.Open, MarketState.Open)).toBe(false);
    expect(checkTransition(MarketState.Closed, MarketState.Open, all(CriterionStatus.Met))).toEqual(
      { ok: false, error: "market_transition_invalid" },
    );
  });

  it("does not require criteria to close or pause", () => {
    expect(checkTransition(MarketState.Open, MarketState.Paused, [])).toEqual({ ok: true });
    expect(checkTransition(MarketState.Pilot, MarketState.Closed, [])).toEqual({ ok: true });
  });

  it("requires criteria again when leaving paused to sell", () => {
    expect(
      checkTransition(MarketState.Paused, MarketState.Open, all(CriterionStatus.Pending)),
    ).toEqual({ ok: false, error: "market_criteria_unmet" });
  });
});

describe("paused to open", () => {
  it("refuses opening a market that never sold, even with criteria met", () => {
    expect(
      checkTransition(MarketState.Paused, MarketState.Open, all(CriterionStatus.Met), false),
    ).toEqual({ ok: false, error: "market_transition_invalid" });
  });

  it("allows it after the market has been in pilot or open", () => {
    expect(
      checkTransition(MarketState.Paused, MarketState.Open, all(CriterionStatus.Met), true),
    ).toEqual({ ok: true });
  });
});

describe("edits while selling", () => {
  it("blocks gate fields in pilot and open, allows them when closed or paused", () => {
    expect(canEditMarket(MarketState.Pilot, ["currency"])).toBe(false);
    expect(canEditMarket(MarketState.Open, ["notes", "weekly_order_cap"])).toBe(false);
    expect(canEditMarket(MarketState.Paused, ["currency"])).toBe(true);
    expect(canEditMarket(MarketState.Closed, ["tax_mode"])).toBe(true);
  });

  it("allows non-gate fields while selling", () => {
    expect(canEditMarket(MarketState.Open, ["name", "notes", "url_prefix"])).toBe(true);
  });

  it("blocks returning a criterion to pending while selling", () => {
    expect(canSetCriterionStatus(MarketState.Pilot, CriterionStatus.Pending)).toBe(false);
    expect(canSetCriterionStatus(MarketState.Pilot, CriterionStatus.Met)).toBe(true);
    expect(canSetCriterionStatus(MarketState.Paused, CriterionStatus.Pending)).toBe(true);
  });
});
