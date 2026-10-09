import { createFileRoute } from "@tanstack/react-router";

import { EmptyState } from "@/components/admin/empty-state";
import { PageHeader } from "@/components/admin/page-header";
import { PageSkeleton } from "@/components/admin/skeletons";
import { SalePos } from "@/components/sales/pos";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { getFair } from "@/lib/fairs/fairs.functions";
import { fairTitle } from "@/lib/fairs/types";
import { listChannels } from "@/lib/sales/sales.functions";

export const Route = createFileRoute("/admin/_app/sales/new")({
  head: adminHead("Nova venda"),
  beforeLoad: ({ context }) => requireAction(context, "sales.create"),
  validateSearch: (search: Record<string, unknown>): { fair?: string | undefined } => ({
    fair:
      typeof search["fair"] === "string" && search["fair"] !== ""
        ? (search["fair"] as string)
        : undefined,
  }),
  loaderDeps: ({ search }) => ({ fair: search.fair }),
  loader: async ({ deps }) => ({
    channels: await listChannels(),
    fair: deps.fair ? await getFair({ data: { id: deps.fair } }) : null,
  }),
  pendingComponent: () => <PageSkeleton />,
  component: NewSalePage,
});

function NewSalePage() {
  const { channels: result, fair } = Route.useLoaderData();
  const fairContext = fair?.ok ? { id: fair.fair.id, name: fairTitle(fair.fair) } : undefined;

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6">
      <PageHeader
        title="Nova venda"
        description="Venda direta de artigos em estoque. Para personalizados ou por produzir, crie uma encomenda."
        breadcrumbs={[
          { label: "Operação" },
          { label: "Vendas", to: "/admin/sales" },
          { label: "Nova" },
        ]}
      />
      {result.ok ? (
        <SalePos channels={result.channels} fairContext={fairContext} />
      ) : (
        <EmptyState title="Não foi possível abrir a venda" description={result.message} />
      )}
    </div>
  );
}
