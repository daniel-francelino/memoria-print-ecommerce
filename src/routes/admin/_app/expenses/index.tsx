import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { HandCoins } from "lucide-react";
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
import { listExpenses } from "@/lib/costs/costs.functions";
import {
  expenseNatureLabels,
  expenseStatusLabels,
  settlementLabels,
  type ExpenseNature,
  type Settlement,
} from "@/lib/costs/types";
import { formatDate, formatMoney } from "@/lib/format";

export const Route = createFileRoute("/admin/_app/expenses/")({
  head: adminHead("Despesas"),
  beforeLoad: ({ context }) => requireAction(context, "expenses.view"),
  component: ExpensesPage,
});

const PAGE_SIZE = 10;
type Tab = "confirmed" | "draft" | "voided" | "all";
const ALL = "all";

function ExpensesPage() {
  const auth = useAuth();
  const list = useListState<Tab>("confirmed");
  const [nature, setNature] = useState<"all" | ExpenseNature>(ALL);
  const [settlement, setSettlement] = useState<"all" | Settlement>(ALL);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["expenses", list.status, nature, settlement, list.debouncedSearch, list.page],
    queryFn: () =>
      listExpenses({
        data: {
          page: list.page,
          pageSize: PAGE_SIZE,
          status: list.status,
          search: list.debouncedSearch || undefined,
          ...(nature !== ALL ? { nature } : {}),
          ...(settlement !== ALL ? { settlement } : {}),
        },
      }),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Despesas"
        description="Documentos de despesa, a que dizem respeito e se já foram pagos ao fornecedor."
        breadcrumbs={[{ label: "Finanças" }, { label: "Despesas" }]}
        actions={
          can(auth, "expenses.create") ? (
            <Button asChild>
              <Link to="/admin/expenses/new">Nova despesa</Link>
            </Button>
          ) : null
        }
      />

      <ListToolbar<Tab>
        tabs={[
          { value: "confirmed", label: "Confirmadas" },
          { value: "draft", label: "Rascunhos" },
          { value: "voided", label: "Anuladas" },
          { value: "all", label: "Todas" },
        ]}
        status={list.status}
        onStatusChange={list.setStatus}
        search={list.search}
        onSearchChange={list.setSearch}
        placeholder="Pesquisar por descrição, fornecedor ou referência"
        extra={
          <div className="flex flex-wrap gap-2">
            <Select
              value={nature}
              onValueChange={(value) => {
                setNature(value as "all" | ExpenseNature);
                list.setPage(1);
              }}
            >
              <SelectTrigger className="sm:w-48" aria-label="Natureza">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todas as naturezas</SelectItem>
                {(Object.keys(expenseNatureLabels) as ExpenseNature[]).map((key) => (
                  <SelectItem key={key} value={key}>
                    {expenseNatureLabels[key]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={settlement}
              onValueChange={(value) => {
                setSettlement(value as "all" | Settlement);
                list.setPage(1);
              }}
            >
              <SelectTrigger className="sm:w-40" aria-label="Liquidação">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Toda a liquidação</SelectItem>
                {(Object.keys(settlementLabels) as Settlement[]).map((key) => (
                  <SelectItem key={key} value={key}>
                    {settlementLabels[key]}
                  </SelectItem>
                ))}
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
        emptyIcon={HandCoins}
        emptyTitle="Ainda não há despesas"
        emptyDescription="Registe materiais, impressões, feiras e outras despesas."
        renderRow={(item) => (
          <li key={item.id}>
            <Link
              to="/admin/expenses/$expenseId"
              params={{ expenseId: item.id }}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 transition-colors hover:bg-accent"
            >
              <span className="min-w-0">
                <span className="block font-medium text-foreground">{item.description}</span>
                <span className="block text-sm text-muted-foreground">
                  {formatDate(item.occurredOn)} · {expenseNatureLabels[item.nature]}
                  {item.categoryName ? ` · ${item.categoryName}` : ""}
                  {item.supplier ? ` · ${item.supplier}` : ""}
                </span>
              </span>
              <span className="flex flex-wrap items-center gap-2 text-sm">
                {item.status === "confirmed" ? (
                  <Badge variant="outline">{settlementLabels[item.settlement]}</Badge>
                ) : null}
                <Badge variant={item.status === "voided" ? "destructive" : "secondary"}>
                  {expenseStatusLabels[item.status]}
                </Badge>
                <span className="text-foreground">{formatMoney(item.amountCents)}</span>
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
