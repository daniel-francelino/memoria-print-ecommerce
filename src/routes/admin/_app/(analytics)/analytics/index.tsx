import { createFileRoute } from "@tanstack/react-router";
import { AnalyticsPage } from "@/components/analytics/overview/analytics-page";
import { PAGE_TITLE } from "@/lib/analytics/overview/analytics-texts";
import { Action } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";

export const Route = createFileRoute("/admin/_app/(analytics)/analytics/")({
  head: adminHead(PAGE_TITLE),
  beforeLoad: ({ context }) => requireAction(context, Action.Shop.View),
  component: AnalyticsPage,
});
