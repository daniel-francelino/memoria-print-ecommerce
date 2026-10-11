import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { PaginationBar } from "@/components/admin/pagination-bar";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { can } from "@/lib/auth/actions";
import { useAuth } from "@/lib/auth/use-auth";
import { formatMoney } from "@/lib/format";
import { bucketLabel } from "@/lib/reports/dates";
import {
  exportTopItems,
  getCashflow,
  getChannels,
  getFairs,
  getTopItems,
} from "@/lib/reports/reports.functions";
import { bucketFor, groupLabels, type Group, type ReportFilters } from "@/lib/reports/types";

import { ChartFrame, FlowChart, RankedBars, SERIES, TrendChart, formatCount } from "./charts";
import { ChartSkeleton, Notice, TabHint, TableSkeleton } from "./widgets";

const PAGE_SIZE = 10;

const Th = ({ children, right = false }: { children: React.ReactNode; right?: boolean }) => (
  <th scope="col" className={right ? "px-3 py-2 text-right font-medium" : "px-3 py-2 font-medium"}>
    {children}
  </th>
);
const Td = ({ children, right = false }: { children: React.ReactNode; right?: boolean }) => (
  <td className={right ? "px-3 py-2 text-right text-foreground" : "px-3 py-2 text-foreground"}>
    {children}
  </td>
);

const Table = ({ caption, children }: { caption: string; children: React.ReactNode }) => (
  <div className="overflow-x-auto rounded-2xl border border-border bg-card">
    <table className="w-full text-left text-sm">
      <caption className="sr-only">{caption}</caption>
      {children}
    </table>
  </div>
);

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
            disabled={exporting}
            onClick={() => void download()}
          >
            {exporting ? "Exportando…" : "Exportar CSV"}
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
            tableHead={[groupLabels[group], order === "units" ? "Unidades" : "Vendas líquidas"]}
            tableRows={rows.map((row) => [
              row.label,
              order === "units" ? `${row.units}` : formatMoney(row.revenueCents),
            ])}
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
          <Table caption={`Produtos mais vendidos por ${groupLabels[group]}`}>
            <thead className="border-b border-border text-xs text-muted-foreground">
              <tr>
                <Th>#</Th>
                <Th>{groupLabels[group]}</Th>
                <Th right>Unidades</Th>
                <Th right>Vendas líquidas</Th>
                {withCost ? <Th right>Margem</Th> : null}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={row.key} className="border-t border-border">
                  <Td>{(page - 1) * PAGE_SIZE + index + 1}</Td>
                  <Td>{row.label}</Td>
                  <Td right>{row.units}</Td>
                  <Td right>{formatMoney(row.revenueCents)}</Td>
                  {withCost ? (
                    <Td right>
                      {row.costCents === null
                        ? "—"
                        : `${formatMoney(row.revenueCents - row.costCents)}${row.costMissing ? " (provisória)" : ""}`}
                    </Td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </Table>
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

export function ChannelsTab({ filters }: { filters: ReportFilters }) {
  const { channel: _channel, ...rest } = filters;
  const { data, isLoading } = useQuery({
    queryKey: ["report-channels", rest],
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
  return (
    <div className="space-y-4">
      <ChartFrame
        title="Vendas líquidas por canal"
        description="Onde o dinheiro das vendas nasce, do canal que mais vende para o que menos vende."
        tableHead={["Canal", "Vendas líquidas", "Vendas"]}
        tableRows={[...data.rows]
          .sort((a, b) => b.netCents - a.netCents)
          .map((row) => [row.name, formatMoney(row.netCents), `${row.sales}`])}
      >
        <RankedBars
          valueLabel="Vendas líquidas"
          rows={[...data.rows]
            .sort((a, b) => b.netCents - a.netCents)
            .map((row) => ({ label: row.name, value: row.netCents }))}
        />
      </ChartFrame>
      <Table caption="Vendas por canal">
        <thead className="border-b border-border text-xs text-muted-foreground">
          <tr>
            <Th>Canal</Th>
            <Th right>Vendas</Th>
            <Th right>Unidades</Th>
            <Th right>Vendas líquidas</Th>
            {withCost ? <Th right>Margem</Th> : null}
          </tr>
        </thead>
        <tbody>
          {data.rows.map((row) => (
            <tr key={row.channel} className="border-t border-border">
              <Td>{row.name}</Td>
              <Td right>{row.sales}</Td>
              <Td right>{row.units}</Td>
              <Td right>{formatMoney(row.netCents)}</Td>
              {withCost ? (
                <Td right>
                  {row.costCents === null
                    ? "—"
                    : `${formatMoney(row.netCents - row.costCents)}${row.costMissing ? " (provisória)" : ""}`}
                </Td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}

export function FairsTab({ filters }: { filters: ReportFilters }) {
  const [page, setPage] = useState(1);
  const { data, isLoading, isFetching } = useQuery({
    queryKey: ["report-fairs", filters.from, filters.to, page],
    queryFn: () =>
      getFairs({ data: { from: filters.from, to: filters.to, page, pageSize: PAGE_SIZE } }),
    placeholderData: keepPreviousData,
  });

  if (isLoading) return <TableSkeleton rows={4} />;
  if (!data?.ok)
    return <Notice>{data?.message ?? "Não foi possível calcular o relatório."}</Notice>;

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
              tableHead={["Feira", "Resultado"]}
              tableRows={data.rows.map((row) => [
                row.label,
                row.resultCents === null ? "Por apurar" : formatMoney(row.resultCents),
              ])}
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
          <Table caption="Resultado por feira">
            <thead className="border-b border-border text-xs text-muted-foreground">
              <tr>
                <Th>Feira</Th>
                <Th right>Vendas</Th>
                <Th right>Vendas líquidas</Th>
                <Th right>Despesas</Th>
                <Th right>Resultado</Th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((row) => (
                <tr key={row.label} className="border-t border-border">
                  <Td>{row.label}</Td>
                  <Td right>{row.sales}</Td>
                  <Td right>{formatMoney(row.netCents)}</Td>
                  <Td right>{row.expensesCents === null ? "—" : formatMoney(row.expensesCents)}</Td>
                  <Td right>
                    {row.resultCents === null
                      ? row.costMissing
                        ? "Por apurar"
                        : "—"
                      : formatMoney(row.resultCents)}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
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

export function CashTab({ filters }: { filters: ReportFilters }) {
  const bucket = bucketFor(filters.from, filters.to);
  const { data, isLoading } = useQuery({
    queryKey: ["report-cash", filters.from, filters.to, bucket],
    queryFn: () => getCashflow({ data: { from: filters.from, to: filters.to, bucket } }),
    placeholderData: keepPreviousData,
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <ChartSkeleton />
        <ChartSkeleton />
      </div>
    );
  }
  if (!data?.ok) return <Notice>{data?.message ?? "Sem acesso a pagamentos."}</Notice>;

  const showSuppliers = data.points.some((point) => point.supplierNetCents !== null);
  return (
    <div className="space-y-4">
      <TabHint>
        Fluxo de dinheiro pela data efetiva do movimento. É independente das vendas: um reembolso
        aparece na sua data, não na da venda. Os filtros de canal e artigo não se aplicam.
      </TabHint>
      <ChartFrame
        title="Dinheiro que entrou e saiu"
        description="Colunas para cima são recebimentos, para baixo são reembolsos; a linha é o líquido do período."
        legend={[
          { label: "Recebido", color: SERIES.money },
          { label: "Reembolsado", color: SERIES.cost },
          { label: "Líquido", color: SERIES.ink },
        ]}
        tableHead={["Período", "Recebido", "Reembolsado", "Líquido"]}
        tableRows={data.points.map((point) => [
          bucketLabel(point.bucket, bucket),
          formatMoney(point.receiptsCents),
          formatMoney(point.refundsCents),
          formatMoney(point.netCents),
        ])}
      >
        <FlowChart
          points={data.points.map((point) => ({
            label: bucketLabel(point.bucket, bucket),
            received: point.receiptsCents,
            refunded: point.refundsCents,
            net: point.netCents,
          }))}
        />
      </ChartFrame>
      {showSuppliers ? (
        <ChartFrame
          title="Pago a fornecedores"
          description="Saída de dinheiro por período, separada do resultado."
          tableHead={["Período", "Pago a fornecedores"]}
          tableRows={data.points.map((point) => [
            bucketLabel(point.bucket, bucket),
            formatMoney(point.supplierNetCents ?? 0),
          ])}
        >
          <TrendChart
            valueLabel="Pago a fornecedores"
            color={SERIES.money}
            points={data.points.map((point) => ({
              label: bucketLabel(point.bucket, bucket),
              value: point.supplierNetCents ?? 0,
            }))}
          />
        </ChartFrame>
      ) : null}
    </div>
  );
}
