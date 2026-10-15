import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable, type DataTableColumn } from "@/components/shared/admin/data-table";
import { PaginationBar } from "@/components/shared/admin/pagination-bar";
import { RecordCell } from "@/components/shared/admin/record-cell";
import { Button } from "@/components/shared/ui/button";
import { Label } from "@/components/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/shared/ui/select";
import { useCollectionThumbs, useProductThumbs, useVariantThumbs } from "@/hooks/erp/catalog/use-thumbs";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { formatMoney } from "@/lib/shared/format";
import { exportTopItems, getTopItems } from "@/lib/erp/reports/reports.functions";
import { groupLabels, type Group, type ReportFilters, type TopItem } from "@/lib/erp/reports/types";
import { ChartFrame, RankedBars, formatCount } from "./charts";
import { Notice, TabHint, TableSkeleton } from "./widgets";
import { Margin, PAGE_SIZE, RIGHT } from "./tables-tab-shared";

/** Most sold items: one page at a time from the database, with the full list available as CSV. */
export function ProductsTab({ filters }: { filters: ReportFilters }) {
  const auth = useAuth();
  const [group, setGroup] = useState<Group>("variant");
  const [order, setOrder] = useState<"units" | "revenue">("units");
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ["report-top", filters, group, order, page],
    queryFn: () => getTopItems({ data: { ...filters, group, order, page, pageSize: PAGE_SIZE } }),
    placeholderData: keepPreviousData,
  });

  async function download() {
    if (exporting) return;
    setExporting(true);
    const result = await exportTopItems({ data: { ...filters, group, order } });
    setExporting(false);
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    const url = URL.createObjectURL(new Blob([result.csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `produtos-${filters.from}-${filters.to}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(
      result.truncated
        ? `Exportadas ${result.rows} linhas (lista truncada).`
        : `Exportadas ${result.rows} linhas.`,
    );
  }

  const rows = data?.ok ? data.rows : [];
  const withCost = rows.some((row) => row.costCents !== null);
  // Each ranking row carries the id of what it groups; products, variations and collections have a picture.
  const keys = rows.map((row) => row.key);
  const thumbs = {
    product: useProductThumbs(group === "product" ? keys : []),
    variant: useVariantThumbs(group === "variant" ? keys : []),
    collection: useCollectionThumbs(group === "collection" ? keys : []),
  };
  const hasThumb = group !== "category";
  const columns: DataTableColumn<TopItem>[] = [
    {
      id: "rank",
      label: "#",
      className: "w-12 text-muted-foreground",
      cell: (row) => (page - 1) * PAGE_SIZE + rows.indexOf(row) + 1,
    },
    {
      id: "label",
      label: groupLabels[group],
      cell: (row) => (
        <RecordCell
          showThumb={hasThumb}
          thumbUrl={hasThumb ? thumbs[group][row.key] : undefined}
          thumbTitle={row.label}
        >
          <span className="font-medium text-foreground">{row.label}</span>
        </RecordCell>
      ),
    },
    { id: "units", label: "Unidades", className: RIGHT, cell: (row) => formatCount(row.units) },
    {
      id: "revenue",
      label: "Vendas líquidas",
      className: RIGHT,
      cell: (row) => formatMoney(row.revenueCents),
    },
    ...(withCost
      ? [
          {
            id: "margin",
            label: "Margem",
            className: RIGHT,
            cell: (row: TopItem) => (
              <Margin
                netCents={row.revenueCents}
                costCents={row.costCents}
                missing={row.costMissing}
              />
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-4" aria-busy={isFetching}>
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="top-group">Agrupar por</Label>
          <Select
            value={group}
            onValueChange={(value) => {
              setGroup(value as Group);
              setPage(1);
            }}
          >
            <SelectTrigger id="top-group" className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(groupLabels) as Group[]).map((key) => (
                <SelectItem key={key} value={key}>
                  {groupLabels[key]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="top-order">Ordenar por</Label>
          <Select
            value={order}
            onValueChange={(value) => {
              setOrder(value as "units" | "revenue");
              setPage(1);
            }}
          >
            <SelectTrigger id="top-order" className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="units">Unidades líquidas</SelectItem>
              <SelectItem value="revenue">Receita líquida</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {can(auth, "data.export") ? (
          <Button
            type="button"
            variant="outline"
            loading={exporting}
            onClick={() => void download()} loadingLabel="Exportando…"
          >
            Exportar CSV
          </Button>
        ) : null}
      </div>

      <TabHint>
        Unidades e valor líquidos de devoluções, por identificador estável (a classificação de
        categoria e coleção é a da data da venda). Frete e serviços não aparecem aqui: reconcilie
        com o total em «Visão geral».
      </TabHint>

      {isLoading ? (
        <TableSkeleton rows={PAGE_SIZE} />
      ) : !data?.ok ? (
        <Notice>{data?.message ?? "Não foi possível calcular o relatório."}</Notice>
      ) : rows.length === 0 ? (
        <Notice>Sem vendas neste período e filtros.</Notice>
      ) : (
        <>
          <ChartFrame
            title={`${groupLabels[group]} mais vendidos, por ${order === "units" ? "unidades líquidas" : "receita líquida"}`}
            description={page === 1 ? "Os dez primeiros do período." : `Página ${page} da lista.`}
          >
            <RankedBars
              rows={rows.map((row) => ({
                label: row.label,
                value: order === "units" ? row.units : row.revenueCents,
              }))}
              valueLabel={order === "units" ? "Unidades líquidas" : "Vendas líquidas"}
              format={order === "units" ? formatCount : formatMoney}
            />
          </ChartFrame>
          <DataTable
            rows={rows}
            columns={columns}
            rowKey={(row) => row.key}
            rowLabel={(row) => row.label}
            caption={`Produtos mais vendidos por ${groupLabels[group]}`}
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
