import { createFileRoute } from "@tanstack/react-router";
import { StockListPage } from "@/components/erp/stock/stock-list-page";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { StockAvailability } from "@/lib/erp/stock/types";
import { Action } from "@/lib/shared/auth/actions";

export const Route = createFileRoute("/admin/_app/(erp)/stock/materials")({
  head: adminHead("Stock de materiais"),
  beforeLoad: ({ context }) => requireAction(context, Action.Stock.View),
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    availability?: typeof StockAvailability.Low | typeof StockAvailability.Empty | undefined;
  } => ({
    availability:
      search["availability"] === StockAvailability.Low ||
      search["availability"] === StockAvailability.Empty
        ? search["availability"]
        : undefined,
  }),
  component: StockScopePage,
});

function StockScopePage() {
  return <StockListPage scope="materials" availability={Route.useSearch().availability} />;
}
