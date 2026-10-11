import { createFileRoute, redirect } from "@tanstack/react-router";

import { requireAction } from "@/lib/auth/guards";

/** Stock is split in two screens; the old address opens the products. */
export const Route = createFileRoute("/admin/_app/stock/")({
  beforeLoad: async ({ context }) => {
    await requireAction(context, "stock.view");
    throw redirect({ to: "/admin/stock/products" });
  },
});
