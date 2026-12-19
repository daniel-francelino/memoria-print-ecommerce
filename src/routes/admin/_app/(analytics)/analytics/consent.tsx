import { createFileRoute } from "@tanstack/react-router";
import { AnalyticsScreen } from "@/components/analytics/overview/analytics-layout";
import { ClientEventsTab } from "@/components/analytics/overview/client-events-tab";
import { useAnalyticsDays } from "@/components/analytics/overview/use-analytics-days";
import { TAB_CLIENT, CLIENT_DESCRIPTION } from "@/lib/analytics/overview/analytics-texts";
import { adminHead } from "@/lib/shared/auth/head";

export const Route = createFileRoute("/admin/_app/(analytics)/analytics/consent")({
  head: adminHead(TAB_CLIENT),
  component: Page,
});

function Page() {
  const days = useAnalyticsDays();
  return (
    <AnalyticsScreen title={TAB_CLIENT} description={CLIENT_DESCRIPTION}>
      <ClientEventsTab days={days} />
    </AnalyticsScreen>
  );
}
