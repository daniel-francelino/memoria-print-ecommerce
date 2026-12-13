import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Calculator,
  HandCoins,
  Receipt,
  ShoppingBag,
  TrendingUp,
  Wallet,
} from "lucide-react";
import {
  BlockError,
  BlockSkeleton,
  DashboardBlock,
  LIVE,
} from "@/components/erp/dashboard/dashboard-block";
import { Delta, Kpi, Notice } from "@/components/erp/reports/widgets";
import { formatDate, formatMoney } from "@/lib/shared/format";
import { todayLisbon } from "@/lib/erp/reports/dates";
import { getOverview, getReportOptions } from "@/lib/erp/reports/reports.functions";
import { otherCurrenciesNotice } from "@/lib/erp/reports/currency-notice";
import { previousRange, CostState } from "@/lib/erp/reports/types";
import { percent } from "@/lib/erp/reports/format";
import { QueryKey } from "@/lib/shared/query-keys";

const resultLabel: Record<CostState, string> = {
  [CostState.Definitive]: "Resultado de gestão",
  [CostState.Estimated]: "Resultado estimado",
  [CostState.Pending]: "Resultado a apurar",
};

export function MoneySummary() {
  const to = todayLisbon();
  const from = `${to.slice(0, 8)}01`;
  const before = previousRange(from, to);

  const current = useQuery({
    queryKey: [QueryKey.Dashboard, "money", from, to],
    queryFn: () => getOverview({ data: { from, to } }),
    ...LIVE,
  });
  const previous = useQuery({
    queryKey: [QueryKey.Dashboard, "money", before.from, before.to],
    queryFn: () => getOverview({ data: before }),
    ...LIVE,
  });

  const options = useQuery({
    queryKey: [QueryKey.ReportOptions],
    queryFn: () => getReportOptions(),
    staleTime: 300_000,
  });
  const otherCurrencies =
    options.data?.ok && options.data.options.currencies.length > 1
      ? otherCurrenciesNotice(options.data.options.baseCurrency)
      : null;

  const title = "Dinheiro e resultado do mês";
  const reportLink = (
    <Link
      to="/admin/reports"
      search={{ area: "overview", from, to }}
      className="inline-flex items-center gap-1 text-sm text-primary underline-offset-4 hover:underline"
    >
      Ver relatório <ArrowRight className="size-3.5" aria-hidden="true" />
    </Link>
  );

  if (current.isPending) {
    return (
      <DashboardBlock id="dash-money" title={title}>
        <BlockSkeleton rows={4} height="h-24" />
      </DashboardBlock>
    );
  }
  if (!current.data?.ok) {
    return (
      <DashboardBlock id="dash-money" title={title}>
        <BlockError
          message={current.data?.message ?? "Não foi possível carregar este bloco."}
          onRetry={() => void current.refetch()}
          retrying={current.isFetching}
        />
      </DashboardBlock>
    );
  }

  const o = current.data.overview;
  const money = (cents: number) => formatMoney(cents, o.currency);
  const prev = previous.data?.ok ? previous.data.overview : null;
  const profit = o.profit;
  const q = o.quality;

  return (
    <DashboardBlock id="dash-money" title={title} action={reportLink}>
      <p className="text-xs text-muted-foreground">
        De {formatDate(from)} a {formatDate(to)} (até hoje). Mesmas configurações dos relatórios.
      </p>
      {otherCurrencies ? <Notice>{otherCurrencies}</Notice> : null}
      {profit && profit.costState !== CostState.Definitive ? (
        <Notice>
          {profit.costState === CostState.Pending
            ? `Há ${q.missing} linha(s) com custo a apurar: o resultado ainda não é definitivo.`
            : `Há custos estimados (${q.estimated}) ou parciais (${q.partial}): o resultado é uma estimativa.`}
        </Notice>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Kpi
          label="Vendas líquidas"
          icon={TrendingUp}
          value={money(o.sales.netCents)}
          definition="Vendas confirmadas, após descontos e devoluções. Não é dinheiro recebido."
          delta={prev ? <Delta current={o.sales.netCents} previous={prev.sales.netCents} /> : null}
        />
        <Kpi
          label="Número de vendas"
          icon={Receipt}
          value={o.sales.count}
          definition="Vendas confirmadas; uma venda com várias linhas conta uma vez."
          delta={prev ? <Delta current={o.sales.count} previous={prev.sales.count} /> : null}
        />
        <Kpi
          label="Valor médio por venda"
          icon={ShoppingBag}
          value={o.sales.averageCents === null ? "—" : money(o.sales.averageCents)}
          definition="Vendas líquidas ÷ número de vendas."
        />
        {o.cash ? (
          <Kpi
            label="Recebido líquido"
            icon={Wallet}
            value={money(o.cash.netCents)}
            definition="Dinheiro recebido menos reembolsos, pela data do movimento."
          />
        ) : null}
        {o.balances ? (
          <Kpi
            label="A receber"
            icon={HandCoins}
            value={money(o.balances.toCollectCents)}
            note={
              o.balances.overdueAccounts > 0
                ? `${o.balances.overdueAccounts} conta(s) em atraso (${money(o.balances.overdueCents)})`
                : undefined
            }
            definition="Saldo atual das contas a receber, qualquer que seja o mês."
          />
        ) : null}
        {profit && profit.operatingExpensesCents !== null ? (
          <Kpi
            label={resultLabel[profit.costState]}
            icon={Calculator}
            value={profit.resultCents === null ? "A apurar" : money(profit.resultCents)}
            note={profit.resultCents === null ? undefined : percent(profit.resultPercent)}
            definition="Vendas líquidas − custo vendido − despesas operacionais. Valor de gestão, não fiscal."
          />
        ) : null}
      </div>
    </DashboardBlock>
  );
}
