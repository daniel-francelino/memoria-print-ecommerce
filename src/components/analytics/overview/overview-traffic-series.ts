import { TRAFFIC_SERIES_BOTS, TRAFFIC_SERIES_HUMANS } from "@/lib/analytics/overview/traffic-texts";
import type { StackSeries } from "./chart-data";

export const HUMANS_KEY = "human";
export const BOTS_KEY = "bots";
export const TRAFFIC_SERIES: readonly StackSeries[] = [
  { key: HUMANS_KEY, label: TRAFFIC_SERIES_HUMANS },
  { key: BOTS_KEY, label: TRAFFIC_SERIES_BOTS },
];
