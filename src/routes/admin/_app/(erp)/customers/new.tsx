import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/shared/admin/page-header";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { CustomerForm } from "@/components/erp/customers/customer-form";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { listCustomerSources } from "@/lib/erp/customers/customers.functions";
import { Action } from "@/lib/shared/auth/actions";

export const Route = createFileRoute("/admin/_app/(erp)/customers/new")({
  head: adminHead("Novo cliente"),
  beforeLoad: ({ context }) => requireAction(context, Action.Customers.Create),
  loader: () => listCustomerSources(),
  pendingComponent: () => <PageSkeleton rows={3} />,
  component: NewCustomerPage,
});

function NewCustomerPage() {
  const sources = Route.useLoaderData();

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <PageHeader
        title="Novo cliente"
        breadcrumbs={[
          { label: "Operação" },
          { label: "Clientes", to: "/admin/customers" },
          { label: "Novo cliente" },
        ]}
      />
      <CustomerForm sources={sources.ok ? sources.sources : []} />
    </div>
  );
}
