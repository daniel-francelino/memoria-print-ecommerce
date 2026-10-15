import { createFileRoute, redirect } from "@tanstack/react-router";
import { requireAction } from "@/lib/shared/auth/guards";

export const Route = createFileRoute("/admin/_app/(erp)/stock/")({
  beforeLoad: async ({ context }) => {
    await requireAction(context, "stock.view");
    throw redirect({ to: "/admin/stock/products" });
  },
});
