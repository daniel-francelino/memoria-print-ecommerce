import { createFileRoute } from "@tanstack/react-router";
import { AnalyticsScreen } from "@/components/analytics/overview/analytics-layout";
import { CrawlersTab } from "@/components/analytics/overview/crawlers-tab";
import { useAnalyticsDays } from "@/components/analytics/overview/use-analytics-days";
import {
  TAB_CRAWLERS,
  CRAWLERS_DESCRIPTION,
  CRAWLERS_NOTE,
} from "@/lib/analytics/overview/analytics-texts";
import { adminHead } from "@/lib/shared/auth/head";

export const Route = createFileRoute("/admin/_app/(analytics)/analytics/crawlers")({
  head: adminHead(TAB_CRAWLERS),
  component: Page,
});

function Page() {
  const days = useAnalyticsDays();
  return (
    <AnalyticsScreen
      title={TAB_CRAWLERS}
      description={CRAWLERS_DESCRIPTION}
      aboutExtra={[CRAWLERS_NOTE]}
    >
      <CrawlersTab days={days} />
    </AnalyticsScreen>
  );
}
