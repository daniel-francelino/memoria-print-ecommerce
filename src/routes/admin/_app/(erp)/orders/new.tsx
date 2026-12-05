import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/shared/admin/page-header";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { OrderEditor } from "@/components/erp/orders/order-editor";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { listAssignees } from "@/lib/erp/orders/orders.functions";
import { Action } from "@/lib/shared/auth/actions";

export const Route = createFileRoute("/admin/_app/(erp)/orders/new")({
  head: adminHead("Nova encomenda"),
  beforeLoad: ({ context }) => requireAction(context, Action.Orders.Create),
  validateSearch: (search: Record<string, unknown>): { fair?: string | undefined } => ({
    fair: typeof search["fair"] === "string" && search["fair"] !== "" ? search["fair"] : undefined,
  }),
  loader: () => listAssignees(),
  pendingComponent: () => <PageSkeleton />,
  component: NewOrderPage,
});

function NewOrderPage() {
  const result = Route.useLoaderData();
  const auth = useAuth();
  const { fair } = Route.useSearch();

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <PageHeader
        title="Nova encomenda"
        description="Fica em rascunho até ser confirmada; só então reserva estoque e arranca a produção."
        breadcrumbs={[
          { label: "Operação" },
          { label: "Encomendas", to: "/admin/orders" },
          { label: "Nova" },
        ]}
      />
      <OrderEditor
        assignees={result.ok ? result.assignees : []}
        defaultResponsibleId={auth.user?.id ?? null}
        fairId={fair}
      />
    </div>
  );
}
