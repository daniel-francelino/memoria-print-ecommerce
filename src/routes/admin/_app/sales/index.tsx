import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { Receipt } from "lucide-react";
import { useState } from "react";

import { FilterPopover } from "@/components/admin/filter-popover";
import { ListContent, ListToolbar, listFailure } from "@/components/admin/list-content";
import { PageHeader } from "@/components/admin/page-header";
import { PaginationBar } from "@/components/admin/pagination-bar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useListState } from "@/hooks/use-list-state";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { formatDate, formatMoney } from "@/lib/format";
import { listChannels, listSales } from "@/lib/sales/sales.functions";
import { saleStatusLabels } from "@/lib/sales/types";

export const Route = createFileRoute("/admin/_app/sales/")({
  head: adminHead("Vendas"),
  beforeLoad: ({ context }) => requireAction(context, "sales.view"),
  loader: () => listChannels(),
  component: SalesPage,
});

const PAGE_SIZE = 10;
type Tab = "confirmed" | "voided" | "all";
const ALL = "all";

function SalesPage() {
  const auth = useAuth();
  const channelsResult = Route.useLoaderData();
  const channels = channelsResult.ok ? channelsResult.channels : [];
  const channelName = (key: string) => channels.find((item) => item.key === key)?.name ?? key;

  const list = useListState<Tab>("confirmed");
  const [channel, setChannel] = useState(ALL);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["sales", list.status, channel, from, to, list.debouncedSearch, list.page],
    queryFn: () =>
      listSales({
        data: {
          page: list.page,
          pageSize: PAGE_SIZE,
          status: list.status,
          search: list.debouncedSearch || undefined,
          ...(channel !== ALL ? { channel } : {}),
          ...(from ? { from } : {}),
          ...(to ? { to } : {}),
        },
      }),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Vendas"
        description="O que foi vendido, em que canal e por quanto. Registo interno, sem valor fiscal."
        breadcrumbs={[{ label: "Operação" }, { label: "Vendas" }]}
        actions={
          can(auth, "sales.create") ? (
            <Button asChild>
              <Link to="/admin/sales/new">Nova venda</Link>
            </Button>
          ) : null
        }
      />

      <ListToolbar<Tab>
        tabs={[
          { value: "confirmed", label: "Confirmadas" },
          { value: "voided", label: "Anuladas" },
          { value: "all", label: "Todas" },
        ]}
        status={list.status}
        onStatusChange={list.setStatus}
        search={list.search}
        onSearchChange={list.setSearch}
        placeholder="Pesquisar por número ou cliente"
        extra={
          <FilterPopover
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
            <fieldset className="space-y-1.5">
              <legend className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Período
              </legend>
              <div className="grid grid-cols-2 gap-2">
                <Input
                  type="date"
                  aria-label="Desde"
                  value={from}
                  onChange={(event) => {
                    setFrom(event.target.value);
                    list.setPage(1);
                  }}
                />
                <Input
                  type="date"
                  aria-label="Até"
                  value={to}
                  onChange={(event) => {
                    setTo(event.target.value);
                    list.setPage(1);
                  }}
                />
              </div>
            </fieldset>
          </FilterPopover>
        }
      />
      />

      <ListContent
        isLoading={isLoading}
        isStale={isFetching}
        failure={listFailure(data, isLoading)}
        onRetry={() => void refetch()}
        rows={data?.ok ? data.rows : []}
        search={list.debouncedSearch}
        onClearSearch={() => list.setSearch("")}
        emptyIcon={Receipt}
        emptyTitle="Ainda não há vendas"
        emptyDescription="As vendas diretas e as geradas por encomendas concluídas aparecem aqui."
        renderRow={(sale) => (
          <li key={sale.id}>
            <Link
              to="/admin/sales/$saleId"
              params={{ saleId: sale.id }}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 transition-colors hover:bg-accent"
            >
              <span className="min-w-0">
                <span className="block font-medium text-foreground">
                  {sale.number} · {sale.customerName ?? "Venda anónima"}
                </span>
                <span className="block text-sm text-muted-foreground">
                  {formatDate(sale.saleDate)} · {channelName(sale.channel)}
                  {sale.channelRef ? ` (${sale.channelRef})` : ""}
                  {sale.orderNumber ? ` · ${sale.orderNumber}` : ""}
                </span>
              </span>
              <span className="flex flex-wrap items-center gap-2 text-sm">
                {sale.returnedCents > 0 ? (
                  <Badge variant="secondary">
                    {sale.returnedCents >= sale.totalCents ? "Devolvida" : "Devolução parcial"}
                  </Badge>
                ) : null}
                <Badge variant={sale.status === "voided" ? "destructive" : "outline"}>
                  {saleStatusLabels[sale.status]}
                </Badge>
                <span className="text-foreground">
                  {formatMoney(sale.totalCents - sale.returnedCents)}
                </span>
              </span>
            </Link>
          </li>
        )}
      />

      {data?.ok && data.total > 0 ? (
        <PaginationBar
          page={list.page}
          pageSize={PAGE_SIZE}
          total={data.total}
          onPageChange={list.setPage}
          disabled={isFetching}
        />
      ) : null}
    </div>
  );
}
