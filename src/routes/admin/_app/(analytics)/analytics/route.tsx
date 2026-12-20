import { createFileRoute } from "@tanstack/react-router";
import { AnalyticsLayout } from "@/components/analytics/overview/analytics-layout";
import { parsePeriodSearch } from "@/lib/analytics/overview/period-search";
import { Action } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";

export const Route = createFileRoute("/admin/_app/(analytics)/analytics")({
  beforeLoad: ({ context }) => requireAction(context, Action.Shop.View),
  validateSearch: parsePeriodSearch,
  component: AnalyticsLayout,
});
