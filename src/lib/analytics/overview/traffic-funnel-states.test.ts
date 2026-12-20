import { describe, expect, it } from "vitest";
import {
  FUNNEL_EMPTY_DESCRIPTION,
  FUNNEL_EMPTY_TITLE,
  FUNNEL_OFF_DESCRIPTION,
  FUNNEL_OFF_TITLE,
} from "./funnel-texts";
import {
  TRAFFIC_EMPTY_DESCRIPTION,
  TRAFFIC_EMPTY_TITLE,
  TRAFFIC_OFF_DESCRIPTION,
  TRAFFIC_OFF_TITLE,
  TRAFFIC_PAGES_FILTERED_DESCRIPTION,
  TRAFFIC_PAGES_FILTERED_TITLE,
  TRAFFIC_PAGES_NO_HUMANS_DESCRIPTION,
  TRAFFIC_PAGES_NO_HUMANS_TITLE,
} from "./traffic-texts";

const STATE_STRINGS = [
  TRAFFIC_EMPTY_TITLE,
  TRAFFIC_EMPTY_DESCRIPTION,
  TRAFFIC_OFF_TITLE,
  TRAFFIC_OFF_DESCRIPTION,
  TRAFFIC_PAGES_FILTERED_TITLE,
  TRAFFIC_PAGES_FILTERED_DESCRIPTION,
  TRAFFIC_PAGES_NO_HUMANS_TITLE,
  TRAFFIC_PAGES_NO_HUMANS_DESCRIPTION,
  FUNNEL_EMPTY_TITLE,
  FUNNEL_EMPTY_DESCRIPTION,
  FUNNEL_OFF_TITLE,
  FUNNEL_OFF_DESCRIPTION,
];

describe("traffic and funnel state copy", () => {
  it("is non-empty and free of percentages and small-cell markers", () => {
    for (const text of STATE_STRINGS) {
      expect(text.trim().length).toBeGreaterThan(0);
      expect(text).not.toMatch(/%|<\s*5/);
    }
  });

  it("states the fixed 30-day window on the funnel empty state", () => {
    expect(FUNNEL_EMPTY_DESCRIPTION).toContain("30 dias");
  });
});
