import { getRouteApi, useNavigate } from "@tanstack/react-router";
import type { AnalyticsPeriodDays } from "@/lib/analytics/overview/traffic-types";

const analyticsRoute = getRouteApi("/admin/_app/(analytics)/analytics");

export const useAnalyticsDays = () => analyticsRoute.useSearch({ select: (search) => search.days });

export const useSetAnalyticsDays = () => {
  const navigate = useNavigate();
  return (days: AnalyticsPeriodDays) =>
    navigate({ to: ".", search: (prev) => ({ ...prev, days }), replace: true });
};
