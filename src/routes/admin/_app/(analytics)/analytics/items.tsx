import { createFileRoute } from "@tanstack/react-router";
import { AnalyticsScreen } from "@/components/analytics/overview/analytics-layout";
import { ItemsTab } from "@/components/analytics/overview/items-tab";
import { useAnalyticsDays } from "@/components/analytics/overview/use-analytics-days";
import { TAB_ITEMS, ITEMS_DESCRIPTION } from "@/lib/analytics/overview/analytics-texts";
import { ITEMS_ABOUT_NOTES } from "@/lib/analytics/overview/items-texts";
import { adminHead } from "@/lib/shared/auth/head";

export const Route = createFileRoute("/admin/_app/(analytics)/analytics/items")({
  head: adminHead(TAB_ITEMS),
  component: Page,
});

function Page() {
  const days = useAnalyticsDays();
  return (
    <AnalyticsScreen
      title={TAB_ITEMS}
      description={ITEMS_DESCRIPTION}
      aboutExtra={ITEMS_ABOUT_NOTES}
    >
      <ItemsTab days={days} />
    </AnalyticsScreen>
  );
}
