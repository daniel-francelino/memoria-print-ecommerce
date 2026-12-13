import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  Calculator,
  ClipboardList,
  Coins,
  HandCoins,
  ListChecks,
  Package,
  Percent,
  Receipt,
  ReceiptText,
  ShoppingBag,
  Store,
  TrendingUp,
  Undo2,
  Wallet,
} from "lucide-react";
import { useState } from "react";
import { InfoTip } from "@/components/shared/admin/info-tip";
import { formatDate, formatDateTime } from "@/lib/shared/format";
import { useReportMoney } from "./report-currency";
import { getOverview, getReportOptions, getSeries } from "@/lib/erp/reports/reports.functions";
import { otherCurrenciesNotice } from "@/lib/erp/reports/currency-notice";
import { bucketLabel } from "@/lib/erp/reports/dates";
import {
  bucketFor,
  previousRange,
  CostState,
  type ReportFilters,
  Bucket,
} from "@/lib/erp/reports/types";
import { ChartFrame, CompositionBar, SERIES, TrendChart } from "./charts";
import { ChartSkeleton, Delta, Kpi, Notice, ReportSkeleton } from "./widgets";
import { percent } from "@/lib/erp/reports/format";
import { QueryKey } from "@/lib/shared/query-keys";

const stateLabel: Record<CostState, string> = {
  [CostState.Definitive]: "Resultado de gestão",
  [CostState.Estimated]: "Resultado estimado",
  [CostState.Pending]: "Resultado a apurar",
};

const NOT_COMPARABLE_NOTICE = (currency: string) =>
  `Valores em ${currency}. Custos, despesas, pagamentos a fornecedores e resultado estão em moeda base e não se convertem: nesta moeda só se mostram vendas, recebimentos e saldos.`;

export function OverviewTab({ filters }: { filters: ReportFilters }) {
  const formatMoney = useReportMoney();
  const [compare, setCompare] = useState(false);
  const previous = previousRange(filters.from, filters.to);
  const bucket = bucketFor(filters.from, filters.to);

  const current = useQuery({
    queryKey: [QueryKey.ReportOverview, filters],
    queryFn: () => getOverview({ data: filters }),
    placeholderData: keepPreviousData,
  });
  const options = useQuery({
    queryKey: [QueryKey.ReportOptions],
    queryFn: () => getReportOptions(),
    staleTime: 300_000,
  });
  const before = useQuery({
    queryKey: [QueryKey.ReportOverview, { ...filters, ...previous }],
    queryFn: () => getOverview({ data: { ...filters, ...previous } }),
    enabled: compare,
  });
  const series = useQuery({
    queryKey: [QueryKey.ReportSeries, filters, bucket],
    queryFn: () => getSeries({ data: { ...filters, bucket } }),
    placeholderData: keepPreviousData,
  });
  const seriesBefore = useQuery({
    queryKey: [QueryKey.ReportSeries, { ...filters, ...previous }, bucket],
    queryFn: () => getSeries({ data: { ...filters, ...previous, bucket } }),
    enabled: compare,
  });

  if (current.isLoading) return <ReportSkeleton />;
  if (!current.data?.ok) {
    return <Notice>{current.data?.message ?? "Não foi possível calcular o relatório."}</Notice>;
  }

  const o = current.data.overview;
  const prev = compare && before.data?.ok ? before.data.overview : null;
  const prevNet = prev ? prev.sales.netCents : null;
  const profit = o.profit;
  const q = o.quality;

  return (
    <div className="space-y-6" aria-busy={current.isFetching}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          Consulta feita em {formatDateTime(o.generatedAt)}
          <InfoTip label="Sobre este cálculo">
            Versão de cálculo {o.version}. Devoluções e custos revisados depois atualizam o período
            da venda original, por isso períodos anteriores podem mudar.
          </InfoTip>
        </span>
        <label className="flex items-center gap-2 text-sm text-foreground">
          <input
            type="checkbox"
            checked={compare}
            onChange={(event) => setCompare(event.target.checked)}
          />
          Comparar com {formatDate(previous.from)} a {formatDate(previous.to)}
        </label>
      </div>

      {o.filtered ? (
        <Notice>
          Filtros de artigo ativos: os valores são das linhas escolhidas, sem frete. O número de
          vendas conta vendas com pelo menos uma linha escolhida. Pagamentos, despesas gerais e o
          resultado global não se aplicam a este subconjunto e ficam ocultos.
        </Notice>
      ) : o.scoped ? (
        <Notice>
          Com um canal escolhido, o resultado global e os pagamentos ficam ocultos: as despesas
          gerais e o dinheiro não estão atribuídos a canais.
        </Notice>
      ) : null}

      {!o.costComparable ? (
        <Notice>{NOT_COMPARABLE_NOTICE(o.currency)}</Notice>
      ) : options.data?.ok && options.data.options.currencies.length > 1 ? (
        <Notice>{otherCurrenciesNotice(options.data.options.baseCurrency)}</Notice>
      ) : null}

      <section aria-labelledby="rep-sales" className="space-y-3">
        <h2 id="rep-sales" className="flex items-center gap-2 heading-card text-foreground">
          <TrendingUp className="size-5 text-muted-foreground" aria-hidden="true" />
          Vendas
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Kpi
            label="Vendas líquidas"
            icon={TrendingUp}
            value={formatMoney(o.sales.netCents)}
            definition="Vendas confirmadas, após descontos e devoluções comerciais. Não inclui anuladas nem dinheiro recebido."
            delta={prev ? <Delta current={o.sales.netCents} previous={prevNet} /> : null}
          />
          <Kpi
            label="Número de vendas"
            icon={Receipt}
            value={o.sales.count}
            definition="Vendas confirmadas; uma venda com várias linhas conta uma vez."
            delta={prev ? <Delta current={o.sales.count} previous={prev.sales.count} /> : null}
          />
          <Kpi
            label={
              o.filtered
                ? "Valor médio dos artigos selecionados por venda"
                : "Valor médio por venda"
            }
            value={o.sales.averageCents === null ? "—" : formatMoney(o.sales.averageCents)}
            icon={ShoppingBag}
            definition="Vendas líquidas ÷ número de vendas."
          />
          <Kpi
            label="Unidades vendidas líquidas"
            icon={Package}
            value={o.sales.units}
            definition="Unidades vendidas menos devolvidas. Frete e serviços não contam."
            delta={prev ? <Delta current={o.sales.units} previous={prev.sales.units} /> : null}
          />
          <Kpi
            label="Devoluções"
            icon={Undo2}
            value={
              o.sales.returnsCount === null
                ? formatMoney(o.sales.returnsCents)
                : `${o.sales.returnsCount}`
            }
            note={o.sales.returnsCount === null ? undefined : formatMoney(o.sales.returnsCents)}
            definition="Créditos comerciais já descontados nas vendas líquidas. O reembolso em dinheiro aparece em Recebimentos."
          />
        </div>

        {series.data?.ok ? (
          <ChartFrame
            title={`Vendas líquidas por ${bucket === Bucket.Day ? "dia" : bucket === Bucket.Week ? "semana" : "mês"}`}
            description={
              compare
                ? `A linha tracejada é o período anterior (${formatDate(previous.from)} a ${formatDate(previous.to)}), na mesma posição.`
                : "O melhor período está marcado com o valor. Ative «Comparar» para ver o período anterior."
            }
            legend={
              compare
                ? [
                    { label: "Vendas líquidas", color: SERIES.sales },
                    { label: "Período anterior", color: SERIES.previous, dashed: true },
                  ]
                : undefined
            }
          >
            <TrendChart
              valueLabel="Vendas líquidas"
              points={series.data.points.map((point, index) => ({
                label: bucketLabel(point.bucket, bucket),
                value: point.netCents,
                ...(compare
                  ? {
                      previous:
                        seriesBefore.data?.ok && seriesBefore.data.points[index]
                          ? seriesBefore.data.points[index].netCents
                          : null,
                    }
                  : {}),
              }))}
            />
          </ChartFrame>
        ) : series.data ? (
          <Notice>{series.data.message}</Notice>
        ) : (
          <ChartSkeleton />
        )}
      </section>

      {profit ? (
        <section aria-labelledby="rep-profit" className="space-y-3">
          <h2 id="rep-profit" className="flex items-center gap-2 heading-card text-foreground">
            <Calculator className="size-5 text-muted-foreground" aria-hidden="true" />
            Custos e resultado
          </h2>
          {profit.costState !== CostState.Definitive ? (
            <Notice>
              {profit.costState === CostState.Pending
                ? `Há ${q.missing} linha(s) com custo a apurar: o resultado ainda não é definitivo. Os valores abaixo são só os custos conhecidos.`
                : `Há custos estimados (${q.estimated}) ou parciais (${q.partial}): o resultado é uma estimativa.`}
            </Notice>
          ) : null}
          {profit.operatingExpensesCents !== null && o.sales.netCents > 0 ? (
            <ChartFrame
              title="Para onde foi o dinheiro das vendas"
              description="Cada segmento é uma parte das vendas líquidas do período."
            >
              <CompositionBar
                netCents={o.sales.netCents}
                costCents={profit.costCents}
                expensesCents={profit.operatingExpensesCents}
              />
            </ChartFrame>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi
              label="Custo de produção vendido"
              icon={Coins}
              value={formatMoney(profit.costCents)}
              definition="Custo atribuído às unidades vendidas; volta a subir quando os artigos devolvidos voltam ao estoque."
              note={`${q.actual} apurado(s), ${q.partial} parcial(is), ${q.estimated} estimado(s), ${q.missing} a apurar`}
            />
            <Kpi
              label="Margem de produção"
              icon={Percent}
              value={formatMoney(profit.marginCents)}
              note={percent(profit.marginPercent)}
              definition="Vendas líquidas − custo de produção vendido."
            />
            {profit.operatingExpensesCents !== null ? (
              <Kpi
                label="Despesas operacionais"
                icon={ReceiptText}
                value={formatMoney(profit.operatingExpensesCents)}
                definition="Despesas gerais, de feira e de venda confirmadas no período (por data da despesa), sem repetir o que já está no custo de produção."
              />
            ) : null}
            {profit.operatingExpensesCents !== null ? (
              <Kpi
                label={stateLabel[profit.costState]}
                icon={Calculator}
                value={profit.resultCents === null ? "A apurar" : formatMoney(profit.resultCents)}
                note={profit.resultCents === null ? undefined : percent(profit.resultPercent)}
                definition="Vendas líquidas − custo vendido − despesas operacionais. Valor de gestão, não fiscal."
              />
            ) : null}
          </div>
        </section>
      ) : null}

      {o.balances || o.cash ? (
        <section aria-labelledby="rep-money" className="space-y-3">
          <h2 id="rep-money" className="flex items-center gap-2 heading-card text-foreground">
            <Wallet className="size-5 text-muted-foreground" aria-hidden="true" />
            Dinheiro
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {o.cash ? (
              <Kpi
                label="Recebido líquido no período"
                icon={Wallet}
                value={formatMoney(o.cash.netCents)}
                note={`Recebimentos ${formatMoney(o.cash.receiptsCents)} · reembolsos ${formatMoney(o.cash.refundsCents)}`}
                definition="Dinheiro efetivamente recebido menos reembolsos, pela data do movimento. Não aumenta as vendas."
              />
            ) : null}
            {o.supplierNetCents !== null ? (
              <Kpi
                label="Pago a fornecedores"
                icon={Store}
                value={formatMoney(o.supplierNetCents)}
                definition="Pagamentos menos devoluções de fornecedores no período. É uma saída de dinheiro, separada do resultado."
              />
            ) : null}
            {o.balances ? (
              <>
                <Kpi
                  label="A receber (saldo atual)"
                  icon={HandCoins}
                  value={formatMoney(o.balances.toCollectCents)}
                  note={`${o.balances.overdueAccounts} conta(s) em atraso: ${formatMoney(o.balances.overdueCents)}`}
                  definition="Situação à hora da consulta; o período não limita este saldo."
                />
                <Kpi
                  label="A devolver (saldo atual)"
                  icon={Undo2}
                  value={formatMoney(o.balances.toRefundCents)}
                  definition="Dinheiro recebido acima do que é devido, a reembolsar."
                />
              </>
            ) : null}
          </div>
        </section>
      ) : null}

      {o.openOrders ? (
        <section aria-labelledby="rep-open" className="space-y-3">
          <h2 id="rep-open" className="flex items-center gap-2 heading-card text-foreground">
            <ListChecks className="size-5 text-muted-foreground" aria-hidden="true" />
            Trabalho em andamento
          </h2>
          <Kpi
            label="Encomendas em andamento"
            icon={ClipboardList}
            value={o.openOrders.count}
            note={formatMoney(o.openOrders.agreedCents)}
            definition="Encomendas confirmadas ainda por fechar. Só entram nas vendas quando a encomenda é encerrada."
          />
        </section>
      ) : null}
    </div>
  );
}
