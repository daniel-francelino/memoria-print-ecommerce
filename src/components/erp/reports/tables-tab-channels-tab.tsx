import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { DataTable, type DataTableColumn } from "@/components/shared/admin/data-table";
import { formatNumber } from "@/lib/shared/format";
import { useReportMoney } from "./report-currency";
import { getChannels } from "@/lib/erp/reports/reports.functions";
import type { ChannelRow, ReportFilters } from "@/lib/erp/reports/types";
import { ChartFrame, RankedBars, SERIES } from "./charts";
import { ChartSkeleton, Notice, TableSkeleton } from "./widgets";
import { Margin, RIGHT } from "./tables-tab-shared";
import { formatCount } from "@/lib/erp/reports/format";
import { QueryKey } from "@/lib/shared/query-keys";

function Share({ part, total }: { part: number; total: number }) {
  const value = total > 0 ? Math.max(part, 0) / total : 0;
  return (
    <div className="ml-auto flex w-32 items-center gap-2">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
        <div
          className="h-full rounded-full"
          style={{ width: `${value * 100}%`, background: SERIES.sales }}
        />
      </div>
      <span className="w-10 text-right text-xs text-muted-foreground">
        {formatNumber(value * 100, 0)}%
      </span>
    </div>
  );
}

export function ChannelsTab({ filters }: { filters: ReportFilters }) {
  const formatMoney = useReportMoney();
  const { channel: _channel, ...rest } = filters;
  const { data, isLoading } = useQuery({
    queryKey: [QueryKey.ReportChannels, rest],
    queryFn: () => getChannels({ data: rest }),
    placeholderData: keepPreviousData,
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <ChartSkeleton />
        <TableSkeleton rows={4} />
      </div>
    );
  }
  if (!data?.ok)
    return <Notice>{data?.message ?? "Não foi possível calcular o relatório."}</Notice>;
  if (data.rows.length === 0) return <Notice>Sem vendas neste período e filtros.</Notice>;

  const withCost = data.rows.some((row) => row.costCents !== null);
  const sorted = [...data.rows].sort((a, b) => b.netCents - a.netCents);
  const totalNet = sorted.reduce((sum, row) => sum + Math.max(row.netCents, 0), 0);
  const columns: DataTableColumn<ChannelRow>[] = [
    {
      id: "channel",
      label: "Canal",
      cell: (row) => <span className="font-medium text-foreground">{row.name}</span>,
    },
    { id: "sales", label: "Vendas", className: RIGHT, cell: (row) => formatCount(row.sales) },
    { id: "units", label: "Unidades", className: RIGHT, cell: (row) => formatCount(row.units) },
    {
      id: "net",
      label: "Vendas líquidas",
      className: RIGHT,
      cell: (row) => formatMoney(row.netCents),
    },
    {
      id: "share",
      label: "Participação",
      className: "text-right",
      cell: (row) => <Share part={row.netCents} total={totalNet} />,
    },
    ...(withCost
      ? [
          {
            id: "margin",
            label: "Margem",
            className: RIGHT,
            cell: (row: ChannelRow) => (
              <Margin netCents={row.netCents} costCents={row.costCents} missing={row.costMissing} />
            ),
          },
        ]
      : []),
  ];
  return (
    <div className="space-y-4">
      <ChartFrame
        title="Vendas líquidas por canal"
        description="Onde o dinheiro das vendas nasce, do canal que mais vende para o que menos vende."
      >
        <RankedBars
          valueLabel="Vendas líquidas"
          rows={[...data.rows]
            .sort((a, b) => b.netCents - a.netCents)
            .map((row) => ({ label: row.name, value: row.netCents }))}
        />
      </ChartFrame>
      <DataTable
        rows={sorted}
        columns={columns}
        rowKey={(row) => row.channel}
        rowLabel={(row) => row.name}
        caption="Vendas por canal"
      />
    </div>
  );
}
