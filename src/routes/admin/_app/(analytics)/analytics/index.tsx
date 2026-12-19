import { createFileRoute } from "@tanstack/react-router";
import { AnalyticsScreen } from "@/components/analytics/overview/analytics-layout";
import { TrafficTab } from "@/components/analytics/overview/traffic-tab";
import { useAnalyticsDays } from "@/components/analytics/overview/use-analytics-days";
import { PAGE_DESCRIPTION, PAGE_TITLE } from "@/lib/analytics/overview/analytics-texts";
import { adminHead } from "@/lib/shared/auth/head";

export const Route = createFileRoute("/admin/_app/(analytics)/analytics/")({
  head: adminHead(PAGE_TITLE),
  component: Page,
});

function Page() {
  const days = useAnalyticsDays();
  return (
    <AnalyticsScreen title={PAGE_TITLE} description={PAGE_DESCRIPTION}>
      <TrafficTab days={days} />
    </AnalyticsScreen>
  );
}
