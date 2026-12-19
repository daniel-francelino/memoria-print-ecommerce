import { createFileRoute } from "@tanstack/react-router";
import { AnalyticsScreen } from "@/components/analytics/overview/analytics-layout";
import { TrafficTab } from "@/components/analytics/overview/traffic-tab";
import { useAnalyticsDays } from "@/components/analytics/overview/use-analytics-days";
import { TAB_TRAFFIC, TRAFFIC_DESCRIPTION } from "@/lib/analytics/overview/analytics-texts";
import { adminHead } from "@/lib/shared/auth/head";

export const Route = createFileRoute("/admin/_app/(analytics)/analytics/traffic")({
  head: adminHead(TAB_TRAFFIC),
  component: Page,
});

function Page() {
  const days = useAnalyticsDays();
  return (
    <AnalyticsScreen title={TAB_TRAFFIC} description={TRAFFIC_DESCRIPTION}>
      <TrafficTab days={days} />
    </AnalyticsScreen>
  );
}
