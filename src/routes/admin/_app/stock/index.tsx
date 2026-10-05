import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { Boxes } from "lucide-react";
import { useState } from "react";

import { ListContent, ListToolbar, listFailure } from "@/components/admin/list-content";
import { PageHeader } from "@/components/admin/page-header";
import { PaginationBar } from "@/components/admin/pagination-bar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { listStock } from "@/lib/stock/stock.functions";
import {
  availabilityLabel,
  formatQuantity,
  stockKindLabels,
  type StockKind,
} from "@/lib/stock/types";

export const Route = createFileRoute("/admin/_app/stock/")({
  head: adminHead("Stock"),
  beforeLoad: ({ context }) => requireAction(context, "stock.view"),
  component: StockPage,
});

const PAGE_SIZE = 10;
type Tab = "active" | "inactive" | "all";
type Availability = "all" | "low" | "empty" | "ok";

function StockPage() {
  const auth = useAuth();
  const list = useListState<Tab>("active");
  const [kind, setKind] = useState<"all" | StockKind>("all");
  const [availability, setAvailability] = useState<Availability>("all");

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["stock", list.status, kind, availability, list.debouncedSearch, list.page],
    queryFn: () =>
      listStock({
        data: {
          page: list.page,
          pageSize: PAGE_SIZE,
          status: list.status,
          kind,
          availability,
          search: list.debouncedSearch || undefined,
        },
      }),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Stock"
        description="Quanto há, quanto está reservado e quanto está disponível: produtos acabados, embalagens e materiais."
        breadcrumbs={[{ label: "Operação" }, { label: "Stock" }]}
        actions={
          can(auth, "stock.manage_items") ? (
            <Button asChild>
              <Link to="/admin/stock/new">Novo item</Link>
            </Button>
          ) : null
        }
      />

      <ListToolbar<Tab>
        tabs={[
          { value: "active", label: "Ativos" },
          { value: "inactive", label: "Inativos" },
          { value: "all", label: "Todos" },
        ]}
        status={list.status}
        onStatusChange={list.setStatus}
        search={list.search}
        onSearchChange={list.setSearch}
        placeholder="Pesquisar por nome ou SKU"
        extra={
          <div className="flex flex-wrap gap-2">
            <Select
              value={kind}
              onValueChange={(value) => {
                setKind(value as "all" | StockKind);
                list.setPage(1);
              }}
            >
              <SelectTrigger className="sm:w-44" aria-label="Tipo">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os tipos</SelectItem>
                {(Object.keys(stockKindLabels) as StockKind[]).map((key) => (
                  <SelectItem key={key} value={key}>
                    {stockKindLabels[key]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={availability}
              onValueChange={(value) => {
                setAvailability(value as Availability);
                list.setPage(1);
              }}
            >
              <SelectTrigger className="sm:w-44" aria-label="Disponibilidade">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Toda a disponibilidade</SelectItem>
                <SelectItem value="low">Stock baixo</SelectItem>
                <SelectItem value="empty">Sem disponibilidade</SelectItem>
                <SelectItem value="ok">Disponível</SelectItem>
              </SelectContent>
            </Select>
          </div>
        }
      />

      <ListContent
        isLoading={isLoading}
        isStale={isFetching}
        failure={listFailure(data, isLoading)}
        onRetry={() => void refetch()}
        rows={data?.ok ? data.rows : []}
        search={list.debouncedSearch}
        onClearSearch={() => list.setSearch("")}
        emptyIcon={Boxes}
        emptyTitle="Ainda não há itens de stock"
        emptyDescription="Os produtos acabados aparecem quando uma variação é fornecida por stock; crie aqui embalagens e materiais."
        renderRow={(item) => (
          <li key={item.id}>
            <Link
              to="/admin/stock/$stockItemId"
              params={{ stockItemId: item.id }}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 transition-colors hover:bg-accent"
            >
              <span className="min-w-0">
                <span className="block font-medium text-foreground">{item.name}</span>
                <span className="block text-sm text-muted-foreground">
                  {stockKindLabels[item.kind]} · mínimo{" "}
                  {formatQuantity(item.minQuantity, item.unit)}
                </span>
              </span>
              <span className="flex flex-wrap items-center gap-3 text-sm">
                <span className="text-right">
                  <span className="block text-foreground">
                    Físico {formatQuantity(item.physical, item.unit)}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    Reservado {formatQuantity(item.reserved, item.unit)} · Disponível{" "}
                    {formatQuantity(item.available, item.unit)}
                  </span>
                </span>
                <Badge variant={item.isLow && item.status === "active" ? "secondary" : "outline"}>
                  {availabilityLabel(item)}
                </Badge>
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
