import { createFileRoute } from "@tanstack/react-router";

import { StockListPage } from "@/components/stock/stock-list-page";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { StockAvailability } from "@/lib/stock/types";

export const Route = createFileRoute("/admin/_app/stock/materials")({
  head: adminHead("Stock de materiais"),
  beforeLoad: ({ context }) => requireAction(context, "stock.view"),
  // Availability the dashboard narrowed the list to.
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
