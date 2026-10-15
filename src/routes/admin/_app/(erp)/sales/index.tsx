import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Ban, Receipt, Undo2 } from "lucide-react";
import { useState } from "react";

import { DataTable } from "@/components/shared/admin/data-table";
import { ListFilters } from "@/components/shared/admin/list-filters";
import { ListHeaderActions } from "@/components/shared/admin/list-header-actions";
import { ListToolbar } from "@/components/shared/admin/list-content";
import { PageHeader } from "@/components/shared/admin/page-header";
import { SearchableEmptyState } from "@/components/shared/admin/searchable-empty-state";
import {
  SaleReturnDialog,
  SaleVoidDialog,
  type SaleRef,
} from "@/components/erp/sales/sale-dialogs";
import {
  SALE_PAGE_SIZE,
  saleColumns,
  saleTabs,
  type SaleTab,
} from "@/components/erp/sales/sale-columns";
import { DateRangePicker } from "@/components/shared/ui/date-range-picker";
import { useListState } from "@/hooks/shared/use-list-state";
import { can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { listTableProps, rowActionsFor } from "@/lib/shared/list-table";
import { listChannels, listSales } from "@/lib/erp/sales/sales.functions";
import type { SaleListItem } from "@/lib/erp/sales/types";
import { SaleStatus } from "@/lib/erp/sales/types";

export const Route = createFileRoute("/admin/_app/(erp)/sales/")({
  head: adminHead("Vendas"),
  beforeLoad: ({ context }) => requireAction(context, "sales.view"),
  loader: () => listChannels(),
  component: SalesPage,
});

const ALL = "all";

function SalesPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const auth = useAuth();
  const channelsResult = Route.useLoaderData();
  const channels = channelsResult.ok ? channelsResult.channels : [];
  const channelName = (key: string) => channels.find((item) => item.key === key)?.name ?? key;

  const list = useListState<SaleTab>(SaleStatus.Confirmed);
  const [channel, setChannel] = useState(ALL);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const query = useQuery({
    queryKey: ["sales", list.status, channel, from, to, list.debouncedSearch, list.page],
    queryFn: () =>
      listSales({
        data: {
          page: list.page,
          pageSize: SALE_PAGE_SIZE,
          status: list.status,
          search: list.debouncedSearch || undefined,
          ...(channel !== ALL ? { channel } : {}),
          ...(from ? { from } : {}),
          ...(to ? { to } : {}),
        },
      }),
    placeholderData: keepPreviousData,
  });
  const table = listTableProps({ query, list, pageSize: SALE_PAGE_SIZE });

  // Return and void: only for confirmed sales and for who may void. A sale whose whole value was
  // already returned has nothing left to return.
  const [returning, setReturning] = useState<SaleRef | null>(null);
  const [voiding, setVoiding] = useState<SaleRef | null>(null);
  const canVoid = can(auth, "sales.void");
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["sales"] });
  const baseActions = rowActionsFor<SaleListItem>({
    onEdit: (sale) =>
      void router.navigate({ to: "/admin/sales/$saleId", params: { saleId: sale.id } }),
  });
  const actions = (sale: SaleListItem) => [
    ...(baseActions?.(sale) ?? []),
    ...(canVoid && sale.status === SaleStatus.Confirmed
      ? [
          ...(sale.returnedCents < sale.totalCents
            ? [
                {
                  id: "return",
                  label: "Registrar devolução",
                  icon: Undo2,
                  onSelect: () => setReturning({ id: sale.id, number: sale.number }),
                },
              ]
            : []),
          {
            id: "void",
            label: "Anular venda",
            icon: Ban,
            destructive: true,
            onSelect: () => setVoiding({ id: sale.id, number: sale.number }),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Vendas"
        description="O que foi vendido, em que canal e por quanto. Registro interno, sem valor fiscal."
        breadcrumbs={[{ label: "Operação" }, { label: "Vendas" }]}
        actions={
          <ListHeaderActions
            createLabel="Nova venda"
            canCreate={can(auth, "sales.create")}
            onCreate={() => void router.navigate({ to: "/admin/sales/new" })}
            canDelete={false}
            selectedCount={0}
            deleting={false}
            onDeleteSelected={() => undefined}
          />
        }
      />

      <ListToolbar<SaleTab>
        tabs={saleTabs}
        status={list.status}
        onStatusChange={list.setStatus}
        search={list.search}
        onSearchChange={list.setSearch}
        placeholder="Pesquisar por número ou cliente"
        extra={
          <ListFilters
            groups={[
              {
                id: "channel",
                label: "Canal",
                value: channel,
                defaultValue: ALL,
                options: [
                  { value: ALL, label: "Todos os canais" },
                  ...channels.map((item) => ({ value: item.key, label: item.name })),
                ],
                onChange: (value) => {
                  setChannel(value);
                  list.setPage(1);
                },
              },
            ]}
            extraActive={(from ? 1 : 0) + (to ? 1 : 0)}
            onClear={() => {
              setFrom("");
              setTo("");
              list.setPage(1);
            }}
          >
            <DateRangePicker
              id="sales-period"
              label="Período"
              value={{ from, to }}
              onChange={(range) => {
                setFrom(range.from);
                setTo(range.to);
                list.setPage(1);
              }}
            />
          </ListFilters>
        }
      />

      <DataTable
        {...table}
        caption="Vendas"
        columns={saleColumns(channelName)}
        rowKey={(sale) => sale.id}
        rowLabel={(sale) => sale.number}
        actions={actions}
        empty={
          <SearchableEmptyState
            icon={Receipt}
            search={list.debouncedSearch}
            onClearSearch={() => list.setSearch("")}
            emptyTitle="Ainda não há vendas"
            emptyDescription="As vendas diretas e as geradas por encomendas concluídas aparecem aqui."
            noResultsDescription="Tente outro número ou cliente, ou altere os filtros."
          />
        }
      />

      <SaleReturnDialog sale={returning} onClose={() => setReturning(null)} onDone={refresh} />
      <SaleVoidDialog sale={voiding} onClose={() => setVoiding(null)} onDone={refresh} />
    </div>
  );
}
