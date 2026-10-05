import { createFileRoute } from "@tanstack/react-router";

import { EmptyState } from "@/components/admin/empty-state";
import { PageHeader } from "@/components/admin/page-header";
import { PageSkeleton } from "@/components/admin/skeletons";
import { SalePos } from "@/components/sales/pos";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { listChannels } from "@/lib/sales/sales.functions";

export const Route = createFileRoute("/admin/_app/sales/new")({
  head: adminHead("Nova venda"),
  beforeLoad: ({ context }) => requireAction(context, "sales.create"),
  loader: () => listChannels(),
  pendingComponent: () => <PageSkeleton />,
  component: NewSalePage,
});

function NewSalePage() {
  const result = Route.useLoaderData();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Nova venda"
        description="Venda direta de artigos em stock. Para personalizados ou por produzir, crie uma encomenda."
        breadcrumbs={[
          { label: "Operação" },
          { label: "Vendas", to: "/admin/sales" },
          { label: "Nova" },
        ]}
      />
      {result.ok ? (
        <SalePos channels={result.channels} />
      ) : (
        <EmptyState title="Não foi possível abrir a venda" description={result.message} />
      )}
    </div>
  );
}
