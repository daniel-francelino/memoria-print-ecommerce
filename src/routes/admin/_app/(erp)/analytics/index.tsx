import { createFileRoute } from "@tanstack/react-router";
import { AnalyticsPage } from "@/components/erp/analytics/analytics-page";
import { PAGE_TITLE } from "@/lib/erp/analytics/analytics-texts";
import { Action } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";

export const Route = createFileRoute("/admin/_app/(erp)/analytics/")({
  head: adminHead(PAGE_TITLE),
  beforeLoad: ({ context }) => requireAction(context, Action.Shop.View),
  component: AnalyticsPage,
});
