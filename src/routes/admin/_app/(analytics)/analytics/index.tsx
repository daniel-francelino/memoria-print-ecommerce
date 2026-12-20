import { createFileRoute } from "@tanstack/react-router";
import { AnalyticsScreen } from "@/components/analytics/overview/analytics-layout";
import { OverviewPage } from "@/components/analytics/overview/overview-page";
import { useAnalyticsDays } from "@/components/analytics/overview/use-analytics-days";
import { OVERVIEW_DESCRIPTION, OVERVIEW_TITLE } from "@/lib/analytics/overview/analytics-texts";
import { adminHead } from "@/lib/shared/auth/head";

export const Route = createFileRoute("/admin/_app/(analytics)/analytics/")({
  head: adminHead(OVERVIEW_TITLE),
  component: Page,
});

function Page() {
  const days = useAnalyticsDays();
  return (
    <AnalyticsScreen title={OVERVIEW_TITLE} description={OVERVIEW_DESCRIPTION}>
      <OverviewPage days={days} />
    </AnalyticsScreen>
  );
}
