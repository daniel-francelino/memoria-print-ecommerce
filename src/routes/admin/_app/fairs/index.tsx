import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { Hourglass, Tent } from "lucide-react";

import { ListContent, ListToolbar, listFailure } from "@/components/admin/list-content";
import { PageHeader } from "@/components/admin/page-header";
import { PaginationBar } from "@/components/admin/pagination-bar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useListState } from "@/hooks/use-list-state";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { listFairs } from "@/lib/fairs/fairs.functions";
import { fairKindLabels, fairStatusLabels, fairTitle } from "@/lib/fairs/types";
import { formatDate } from "@/lib/format";

export const Route = createFileRoute("/admin/_app/fairs/")({
  head: adminHead("Feiras"),
  beforeLoad: ({ context }) => requireAction(context, "fairs.view"),
  component: FairsPage,
});

const PAGE_SIZE = 10;
type Tab = "active" | "held" | "closed" | "all";

function FairsPage() {
  const auth = useAuth();
  const list = useListState<Tab>("active");

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["fairs", list.status, list.debouncedSearch, list.page],
    queryFn: () =>
      listFairs({
        data: {
          page: list.page,
          pageSize: PAGE_SIZE,
          status: list.status,
          search: list.debouncedSearch || undefined,
          includeArchived: list.status === "all",
        },
      }),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Feiras"
        description="Cada edição é um registo próprio: candidatura, preparação, stock levado, vendas, despesas e balanço."
        breadcrumbs={[{ label: "Operação" }, { label: "Feiras" }]}
        actions={
          can(auth, "fairs.create") ? (
            <Button asChild>
              <Link to="/admin/fairs/new">Nova feira</Link>
            </Button>
          ) : null
        }
      />

      <ListToolbar<Tab>
        tabs={[
          { value: "active", label: "Em preparação", icon: Hourglass },
          { value: "held", label: "Realizadas" },
          { value: "closed", label: "Canceladas e recusadas" },
          { value: "all", label: "Todas" },
        ]}
        status={list.status}
        onStatusChange={list.setStatus}
        search={list.search}
        onSearchChange={list.setSearch}
        placeholder="Pesquisar por nome, edição ou local"
      />

      <ListContent
        isLoading={isLoading}
        isStale={isFetching}
        failure={listFailure(data, isLoading)}
        onRetry={() => void refetch()}
        rows={data?.ok ? data.rows : []}
        search={list.debouncedSearch}
        onClearSearch={() => list.setSearch("")}
        emptyIcon={Tent}
        emptyTitle="Ainda não há feiras"
        emptyDescription="Registe uma feira para preparar o stock, vender no modo feira e fazer o balanço."
        renderRow={(fair) => (
          <li key={fair.id}>
            <Link
              to="/admin/fairs/$fairId"
              params={{ fairId: fair.id }}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 transition-colors hover:bg-accent"
            >
              <span className="min-w-0">
                <span className="block font-medium text-foreground">{fairTitle(fair)}</span>
                <span className="block text-sm text-muted-foreground">
                  {fairKindLabels[fair.kind]}
                  {fair.startsOn
                    ? ` · ${formatDate(fair.startsOn)}${fair.endsOn && fair.endsOn !== fair.startsOn ? ` a ${formatDate(fair.endsOn)}` : ""}`
                    : " · datas por definir"}
                  {fair.venueName ? ` · ${fair.venueName}` : ""}
                  {fair.seriesName ? ` · série ${fair.seriesName}` : ""}
                </span>
              </span>
              <span className="flex flex-wrap items-center gap-2 text-sm">
                {fair.balancePending ? <Badge variant="secondary">Balanço pendente</Badge> : null}
                {fair.archived ? <Badge variant="outline">Arquivada</Badge> : null}
                <Badge
                  variant={
                    fair.status === "cancelled" || fair.status === "rejected"
                      ? "destructive"
                      : "outline"
                  }
                >
                  {fairStatusLabels[fair.status]}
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
