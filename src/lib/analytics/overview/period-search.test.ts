import { describe, expect, it } from "vitest";
import { parsePeriodSearch } from "./period-search";
import { ANALYTICS_PERIOD_DAYS, DEFAULT_ANALYTICS_DAYS } from "./traffic-types";

const INVALID_NUMBER = 999;
const NEGATIVE_NUMBER = -7;
const FRACTION = 7.5;

describe("parsePeriodSearch", () => {
  it("defaults when the param is missing", () => {
    expect(parsePeriodSearch({})).toEqual({ days: DEFAULT_ANALYTICS_DAYS });
  });

  it("accepts every allowed period as number or string", () => {
    for (const days of ANALYTICS_PERIOD_DAYS) {
      expect(parsePeriodSearch({ days })).toEqual({ days });
      expect(parsePeriodSearch({ days: String(days) })).toEqual({ days });
    }
  });

  it("falls back to the default for invalid values", () => {
    const invalid = [
      INVALID_NUMBER,
      NEGATIVE_NUMBER,
      FRACTION,
      "abc",
      "",
      " ",
      null,
      true,
      [7],
      { days: 7 },
    ];
    for (const days of invalid) {
      expect(parsePeriodSearch({ days })).toEqual({ days: DEFAULT_ANALYTICS_DAYS });
    }
  });
});
