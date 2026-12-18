import { describe, expect, it } from "vitest";
import { UnpaidPhase } from "@/lib/site/shop/account/unpaid-orders-types";
import { isClosedPhase, showPayAction, unpaidPhaseKey } from "@/lib/site/shop/account/unpaid-view";
import { shopTexts, UNPAID_PHASE_KEYS } from "@/lib/site/shop/shop-texts";

describe("unpaidPhaseKey", () => {
  it("returns null for paid and the phase otherwise", () => {
    expect(unpaidPhaseKey(UnpaidPhase.Paid)).toBeNull();
    expect(unpaidPhaseKey(UnpaidPhase.Failed)).toBe("failed");
  });
});

describe("showPayAction", () => {
  it("shows only for payable awaiting or failed orders", () => {
    expect(showPayAction({ canPay: true, phase: UnpaidPhase.Awaiting })).toBe(true);
    expect(showPayAction({ canPay: true, phase: UnpaidPhase.Failed })).toBe(true);
    expect(showPayAction({ canPay: false, phase: UnpaidPhase.Awaiting })).toBe(false);
    expect(showPayAction({ canPay: true, phase: UnpaidPhase.Expired })).toBe(false);
    expect(showPayAction({ canPay: true, phase: UnpaidPhase.Processing })).toBe(false);
    expect(showPayAction({ canPay: true, phase: UnpaidPhase.Review })).toBe(false);
  });
});

describe("isClosedPhase", () => {
  it("flags expired and failed", () => {
    expect(isClosedPhase(UnpaidPhase.Expired)).toBe(true);
    expect(isClosedPhase(UnpaidPhase.Failed)).toBe(true);
    expect(isClosedPhase(UnpaidPhase.Awaiting)).toBe(false);
  });
});

describe("unpaid texts", () => {
  it("has every phase in every language", () => {
    for (const language of ["pt", "en", "es"] as const) {
      for (const key of UNPAID_PHASE_KEYS) {
        expect(shopTexts[language].unpaid.badges[key].length).toBeGreaterThan(0);
        const hint = shopTexts[language].unpaid.hints[key];
        if (key === "awaiting") expect(hint).toBe("");
        else expect(hint.length).toBeGreaterThan(0);
      }
      expect(shopTexts[language].thanks.codeLine("MP-AAAA-BBBB")).toContain("MP-AAAA-BBBB");
      expect(shopTexts[language].unpaid.shipToLine("Ana")).toContain("Ana");
    }
  });
});
