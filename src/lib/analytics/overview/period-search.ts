import {
  ANALYTICS_PERIOD_DAYS,
  DEFAULT_ANALYTICS_DAYS,
  type AnalyticsPeriodDays,
} from "./traffic-types";

const PERIOD_SEARCH_PARAM = "days";

const periodOf = (value: unknown): AnalyticsPeriodDays | undefined => {
  const parsed = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return ANALYTICS_PERIOD_DAYS.find((allowed) => allowed === parsed);
};

export const parsePeriodSearch = (
  search: Record<string, unknown>,
): { days: AnalyticsPeriodDays } => ({
  days: periodOf(search[PERIOD_SEARCH_PARAM]) ?? DEFAULT_ANALYTICS_DAYS,
});
