import { describe, expect, it } from "vitest";
import { priceSuggestionsInput, saveDraftsInput } from "./price-suggestions-schemas";
import type { PriceSuggestionRow } from "./price-suggestions-types";
import {
  decideRow,
  formatCentsInput,
  parseAmountToCents,
  parseEnding,
  isRateOld,
  parseWarningBps,
  statusLabel,
  trustWarnings,
} from "./price-suggestions-view";

const row = (patch: Partial<PriceSuggestionRow> = {}): PriceSuggestionRow => ({
  variantId: "00000000-0000-4000-8000-000000000001",
  sku: "SKU-1",
  productName: "Print",
  eurPriceCents: 1406,
  currentPriceId: null,
  currentState: null,
  currentPriceCents: null,
  currentVersion: null,
  suggestedPriceCents: 1590,
  minPriceCents: 1572,
  shortfallCents: 0,
  status: "ok",
  differs: true,
  fxAsOf: null,
  fxRateAgeHours: null,
  quoteEnvironment: "production",
  quoteSource: "provider",
  quoteAgeHours: 1,
  quoteStale: false,
  ...patch,
});

describe("parseAmountToCents", () => {
  it("parses with integer math", () => {
    expect(parseAmountToCents("15,90")).toBe(1590);
    expect(parseAmountToCents("15.9")).toBe(1590);
    expect(parseAmountToCents("15")).toBe(1500);
    expect(parseAmountToCents("0,01")).toBe(1);
    expect(parseAmountToCents("1.005")).toBeNull();
    expect(parseAmountToCents("0,00")).toBeNull();
    expect(parseAmountToCents("abc")).toBeNull();
    expect(parseAmountToCents("")).toBeNull();
    expect(parseAmountToCents("1000000,01")).toBeNull();
    expect(parseAmountToCents("1000000")).toBe(100000000);
  });
  it("round-trips with formatCentsInput", () => {
    for (const cents of [1, 9, 90, 100, 1590, 99999999]) {
      expect(parseAmountToCents(formatCentsInput(cents))).toBe(cents);
    }
    expect(formatCentsInput(null)).toBe("");
    expect(formatCentsInput(1599)).toBe("15,99");
  });
});

describe("parseEnding and parseWarningBps", () => {
  it("accepts 0 to 99", () => {
    expect(parseEnding("90")).toBe(90);
    expect(parseEnding("0")).toBe(0);
    expect(parseEnding("99")).toBe(99);
    expect(parseEnding("100")).toBeNull();
    expect(parseEnding("")).toBeNull();
    expect(parseEnding("-1")).toBeNull();
  });
  it("accepts 0 to 10000", () => {
    expect(parseWarningBps("1000")).toBe(1000);
    expect(parseWarningBps("10000")).toBe(10000);
    expect(parseWarningBps("10001")).toBeNull();
    expect(parseWarningBps("")).toBeNull();
  });
});

describe("decideRow", () => {
  it("lets an ok suggestion be saved", () => {
    expect(decideRow(row(), "15,90")).toEqual({ cents: 1590, belowMinimum: false, saveable: true });
  });
  it("blocks a below-minimum row until the amount is edited up to the minimum", () => {
    const below = row({ status: "below_minimum", suggestedPriceCents: 1490 });
    expect(decideRow(below, "14,90").saveable).toBe(false);
    expect(decideRow(below, "14,90").belowMinimum).toBe(true);
    expect(decideRow(below, "15,71").saveable).toBe(false);
    expect(decideRow(below, "15,72").saveable).toBe(true);
  });
  it("blocks an ok row edited below the minimum", () => {
    expect(decideRow(row(), "15,00")).toEqual({ cents: 1500, belowMinimum: true, saveable: false });
  });
  it("blocks rows without a computable minimum or status", () => {
    expect(decideRow(row({ status: "cost_unknown", minPriceCents: null }), "15,90").saveable).toBe(
      false,
    );
    expect(
      decideRow(row({ status: "fx_rate_missing", minPriceCents: null }), "15,90").saveable,
    ).toBe(false);
  });
  it("does not offer a save when the amount equals the current price or is invalid", () => {
    expect(decideRow(row({ currentPriceCents: 1590 }), "15,90").saveable).toBe(false);
    expect(decideRow(row(), "x").saveable).toBe(false);
  });
});

describe("schemas", () => {
  it("defaults the ending to 90 and bounds it", () => {
    const base = { marketId: "00000000-0000-4000-8000-000000000001", currency: "USD" };
    expect(priceSuggestionsInput.parse(base).endingCents).toBe(90);
    expect(priceSuggestionsInput.safeParse({ ...base, endingCents: 100 }).success).toBe(false);
    expect(priceSuggestionsInput.safeParse({ ...base, endingCents: 9.5 }).success).toBe(false);
    expect(priceSuggestionsInput.safeParse({ ...base, currency: "usd" }).success).toBe(false);
  });
  it("requires integer cents in drafts", () => {
    const item = { variantId: "00000000-0000-4000-8000-000000000001", version: null };
    const base = { marketId: "00000000-0000-4000-8000-000000000001", currency: "USD" };
    expect(
      saveDraftsInput.safeParse({ ...base, items: [{ ...item, priceCents: 1590 }] }).success,
    ).toBe(true);
    expect(
      saveDraftsInput.safeParse({ ...base, items: [{ ...item, priceCents: 15.9 }] }).success,
    ).toBe(false);
    expect(saveDraftsInput.safeParse({ ...base, items: [] }).success).toBe(false);
  });
});

describe("trust warnings", () => {
  it("flags sandbox, manual and stale quotes only", () => {
    expect(trustWarnings(row())).toEqual([]);
    expect(trustWarnings(row({ quoteEnvironment: "sandbox", quoteSource: "manual" }))).toHaveLength(
      2,
    );
    expect(trustWarnings(row({ quoteStale: true }))).toHaveLength(1);
  });

  it("flags rates older than 48 hours", () => {
    expect(isRateOld(48)).toBe(false);
    expect(isRateOld(49)).toBe(true);
    expect(isRateOld(null)).toBe(false);
  });

  it("labels every economics status", () => {
    expect(statusLabel("fee_unknown")).not.toBe(statusLabel("unexpected"));
    expect(statusLabel("impossible")).not.toBe(statusLabel("unexpected"));
  });
});
