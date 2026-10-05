import { createFileRoute } from "@tanstack/react-router";

import { PageHeader } from "@/components/admin/page-header";
import { PageSkeleton } from "@/components/admin/skeletons";
import { OrderEditor } from "@/components/orders/order-editor";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { listAssignees } from "@/lib/orders/orders.functions";

export const Route = createFileRoute("/admin/_app/orders/new")({
  head: adminHead("Nova encomenda"),
  beforeLoad: ({ context }) => requireAction(context, "orders.create"),
  loader: () => listAssignees(),
  pendingComponent: () => <PageSkeleton />,
  component: NewOrderPage,
});

function NewOrderPage() {
  const result = Route.useLoaderData();
  const auth = useAuth();

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title="Nova encomenda"
        description="Fica em rascunho até ser confirmada; só então reserva stock e arranca a produção."
        breadcrumbs={[
          { label: "Operação" },
          { label: "Encomendas", to: "/admin/orders" },
          { label: "Nova" },
        ]}
      />
      <OrderEditor
        assignees={result.ok ? result.assignees : []}
        defaultResponsibleId={auth.user?.id ?? null}
      />
    </div>
  );
}
