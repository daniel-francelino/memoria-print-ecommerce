import { createFileRoute, redirect } from "@tanstack/react-router";
import { requireAction } from "@/lib/shared/auth/guards";
import { Action } from "@/lib/shared/auth/actions";

export const Route = createFileRoute("/admin/_app/(erp)/stock/")({
  beforeLoad: async ({ context }) => {
    await requireAction(context, Action.Stock.View);
    throw redirect({ to: "/admin/stock/products" });
  },
});
