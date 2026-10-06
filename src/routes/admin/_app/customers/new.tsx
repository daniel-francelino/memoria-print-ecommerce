import { createFileRoute } from "@tanstack/react-router";

import { PageHeader } from "@/components/admin/page-header";
import { PageSkeleton } from "@/components/admin/skeletons";
import { CustomerForm } from "@/components/customers/customer-form";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { listCustomerSources } from "@/lib/customers/customers.functions";

export const Route = createFileRoute("/admin/_app/customers/new")({
  head: adminHead("Novo cliente"),
  beforeLoad: ({ context }) => requireAction(context, "customers.create"),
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
        description="Só o nome é obrigatório. Se já existir alguém com o mesmo email ou telemóvel, mostramos antes de criar."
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
