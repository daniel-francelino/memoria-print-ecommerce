import { createFileRoute } from "@tanstack/react-router";
import { AnalyticsScreen } from "@/components/analytics/overview/analytics-layout";
import { CountriesTab } from "@/components/analytics/overview/countries-tab";
import { useAnalyticsDays } from "@/components/analytics/overview/use-analytics-days";
import { TAB_COUNTRIES, COUNTRIES_DESCRIPTION } from "@/lib/analytics/overview/analytics-texts";
import { adminHead } from "@/lib/shared/auth/head";

export const Route = createFileRoute("/admin/_app/(analytics)/analytics/countries")({
  head: adminHead(TAB_COUNTRIES),
  component: Page,
});

function Page() {
  const days = useAnalyticsDays();
  return (
    <AnalyticsScreen title={TAB_COUNTRIES} description={COUNTRIES_DESCRIPTION}>
      <CountriesTab days={days} />
    </AnalyticsScreen>
  );
}
