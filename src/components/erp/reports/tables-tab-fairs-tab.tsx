import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { DataTable, type DataTableColumn } from "@/components/shared/admin/data-table";
import { PaginationBar } from "@/components/shared/admin/pagination-bar";
import { formatMoney } from "@/lib/shared/format";
import { getFairs } from "@/lib/erp/reports/reports.functions";
import type { FairRow, ReportFilters } from "@/lib/erp/reports/types";
import { ChartFrame, RankedBars, SERIES } from "./charts";
import { Notice, TabHint, TableSkeleton } from "./widgets";
import { PAGE_SIZE, RIGHT } from "./tables-tab-shared";
import { formatCount } from "@/lib/erp/reports/format";
import { QueryKey } from "@/lib/shared/query-keys";

export function FairsTab({ filters }: { filters: ReportFilters }) {
  const [page, setPage] = useState(1);
  const { data, isLoading, isFetching } = useQuery({
    queryKey: [QueryKey.ReportFairs, filters.from, filters.to, page],
    queryFn: () =>
      getFairs({ data: { from: filters.from, to: filters.to, page, pageSize: PAGE_SIZE } }),
    placeholderData: keepPreviousData,
  });

  if (isLoading) return <TableSkeleton rows={4} />;
  if (!data?.ok)
    return <Notice>{data?.message ?? "Não foi possível calcular o relatório."}</Notice>;

  const columns: DataTableColumn<FairRow>[] = [
    {
      id: "fair",
      label: "Feira",
      cell: (row) => <span className="font-medium text-foreground">{row.label}</span>,
    },
    { id: "sales", label: "Vendas", className: RIGHT, cell: (row) => formatCount(row.sales) },
    {
      id: "net",
      label: "Vendas líquidas",
      className: RIGHT,
      cell: (row) => formatMoney(row.netCents),
    },
    {
      id: "expenses",
      label: "Despesas",
      className: RIGHT,
      cell: (row) => (row.expensesCents === null ? "—" : formatMoney(row.expensesCents)),
    },
    {
      id: "result",
      label: "Resultado",
      className: RIGHT,
      cell: (row) =>
        row.resultCents === null ? (
          <span className="text-muted-foreground">{row.costMissing ? "A apurar" : "—"}</span>
        ) : (
          <span
            className={
              row.resultCents < 0 ? "font-medium text-destructive" : "font-medium text-foreground"
            }
          >
            {formatMoney(row.resultCents)}
          </span>
        ),
    },
  ];

  return (
    <div className="space-y-4" aria-busy={isFetching}>
      <TabHint>
        As feiras ainda não existem como registro próprio: agrupam-se pelo nome indicado nas vendas
        do canal «Feira» e nas parcelas de despesa «Feira». Os filtros de artigo não se aplicam. Use
        um período que cubra toda a feira.
      </TabHint>
      {data.rows.length === 0 ? (
        <Notice>Sem feiras neste período.</Notice>
      ) : (
        <>
          {data.rows.some((row) => row.resultCents !== null) ? (
            <ChartFrame
              title="Resultado por feira"
              description="Vendas líquidas menos despesas da feira. Barras em argila são feiras com prejuízo."
            >
              <RankedBars
                valueLabel="Resultado"
                color={SERIES.result}
                negativeColor={SERIES.cost}
                rows={data.rows
                  .filter((row) => row.resultCents !== null)
                  .map((row) => ({ label: row.label, value: row.resultCents ?? 0 }))
                  .sort((a, b) => b.value - a.value)}
              />
            </ChartFrame>
          ) : null}
          <DataTable
            rows={data.rows}
            columns={columns}
            rowKey={(row) => row.label}
            rowLabel={(row) => row.label}
            caption="Resultado por feira"
            refreshing={isFetching}
          />
          <PaginationBar
            page={page}
            pageSize={PAGE_SIZE}
            total={data.total}
            onPageChange={setPage}
            disabled={isFetching}
          />
        </>
      )}
    </div>
  );
}
