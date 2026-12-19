import { createFileRoute } from "@tanstack/react-router";
import { AnalyticsScreen } from "@/components/analytics/overview/analytics-layout";
import { SourcesTab } from "@/components/analytics/overview/sources-tab";
import { useAnalyticsDays } from "@/components/analytics/overview/use-analytics-days";
import { TAB_SOURCES, SOURCES_DESCRIPTION } from "@/lib/analytics/overview/analytics-texts";
import { adminHead } from "@/lib/shared/auth/head";

export const Route = createFileRoute("/admin/_app/(analytics)/analytics/sources")({
  head: adminHead(TAB_SOURCES),
  component: Page,
});

function Page() {
  const days = useAnalyticsDays();
  return (
    <AnalyticsScreen title={TAB_SOURCES} description={SOURCES_DESCRIPTION}>
      <SourcesTab days={days} />
    </AnalyticsScreen>
  );
}
