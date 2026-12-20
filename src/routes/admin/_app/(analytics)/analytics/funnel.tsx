import { createFileRoute } from "@tanstack/react-router";
import { AnalyticsScreen } from "@/components/analytics/overview/analytics-layout";
import { ShopFunnelPanel } from "@/components/analytics/overview/shop-funnel-panel";
import {
  FUNNEL_PAGE_DESCRIPTION,
  FUNNEL_FIXED_CHIP,
  FUNNEL_NOTE,
  TAB_FUNNEL,
} from "@/lib/analytics/overview/analytics-texts";
import { adminHead } from "@/lib/shared/auth/head";

export const Route = createFileRoute("/admin/_app/(analytics)/analytics/funnel")({
  head: adminHead(TAB_FUNNEL),
  component: Page,
});

function Page() {
  return (
    <AnalyticsScreen title={TAB_FUNNEL} description={FUNNEL_PAGE_DESCRIPTION} showPeriod={false}>
      <div>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-border px-2 py-0.5 text-xs font-medium">
            {FUNNEL_FIXED_CHIP}
          </span>
          <p className="text-xs text-muted-foreground">{FUNNEL_NOTE}</p>
        </div>
        <ShopFunnelPanel />
      </div>
    </AnalyticsScreen>
  );
}
