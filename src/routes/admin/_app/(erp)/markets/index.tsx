import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Eye, Globe } from "lucide-react";
import { DataTable, type DataTableAction } from "@/components/shared/admin/data-table";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { PageHeader } from "@/components/shared/admin/page-header";
import { marketColumns } from "@/components/erp/markets/market-columns";
import { CurrencyEconomicsCard } from "@/components/erp/markets/currency-economics-card";
import { CustomerSwitchesCard } from "@/components/erp/shop/customer-switches-card";
import { StoreLimitsCard } from "@/components/erp/markets/store-limits-card";
import { StorePauseCard } from "@/components/erp/markets/store-pause-card";
import { listMarkets } from "@/lib/erp/markets/markets.functions";
import type { MarketListItem } from "@/lib/erp/markets/types";
import { Action } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { QueryKey } from "@/lib/shared/query-keys";

export const Route = createFileRoute("/admin/_app/(erp)/markets/")({
  head: adminHead("Mercados"),
  beforeLoad: ({ context }) => requireAction(context, Action.Markets.View),
  component: MarketsPage,
});

function MarketsPage() {
  const router = useRouter();
  const query = useQuery({ queryKey: [QueryKey.Markets], queryFn: () => listMarkets() });
  const data = query.data;

  const actions = (): DataTableAction<MarketListItem>[] => [
    {
      id: "open",
      label: "Abrir ficha",
      icon: Eye,
      onSelect: (row) =>
        void router.navigate({ to: "/admin/markets/$marketId", params: { marketId: row.id } }),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Mercados"
        description="Os países onde a loja pode vender. Cada mercado só abre quando a equipe decide e os critérios estão cumpridos."
        breadcrumbs={[{ label: "Administração" }, { label: "Mercados" }]}
      />
      <StorePauseCard />
      <StoreLimitsCard />
      <CurrencyEconomicsCard />
      <CustomerSwitchesCard />
      <DataTable
        caption="Mercados"
        rows={data?.ok ? data.markets : []}
        columns={marketColumns}
        rowKey={(item) => item.id}
        rowLabel={(item) => item.name}
        actions={actions}
        loading={query.isLoading}
        refreshing={query.isFetching}
        error={
          data && !data.ok
            ? data.message
            : query.isError
              ? "Não foi possível carregar os mercados."
              : null
        }
        onRetry={() => void query.refetch()}
        empty={
          <EmptyState
            icon={Globe}
            title="Ainda não há mercados"
            description="Os mercados criados aparecem aqui."
          />
        }
      />
    </div>
  );
}
