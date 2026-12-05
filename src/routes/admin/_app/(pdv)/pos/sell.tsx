import { createFileRoute, redirect } from "@tanstack/react-router";
import { PosSell } from "@/components/pdv/sell/pos-sell";
import { requireAction } from "@/lib/shared/auth/guards";
import { PosPageSkeleton } from "@/components/pdv/sell/pos-skeleton";
import { adminHead } from "@/lib/shared/auth/head";
import { listPosSessions } from "@/lib/pdv/sell/pos.functions";
import { Action } from "@/lib/shared/auth/actions";

export const Route = createFileRoute("/admin/_app/(pdv)/pos/sell")({
  head: adminHead("Venda"),
  beforeLoad: ({ context }) => {
    requireAction(context, Action.Pos.Use);
    requireAction(context, Action.Sales.Create);
  },
  loader: async () => {
    const sessions = await listPosSessions();
    if (!sessions.ok || !sessions.mine) throw redirect({ to: "/admin/pos" });
    return { session: sessions.mine };
  },
  pendingMs: 150,
  pendingComponent: PosPageSkeleton,
  component: PosSellPage,
});

function PosSellPage() {
  const { session } = Route.useLoaderData();
  return <PosSell session={session} />;
}
