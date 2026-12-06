import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { bucketLabel } from "@/lib/erp/reports/dates";
import { getCashflow } from "@/lib/erp/reports/reports.functions";
import { bucketFor, type ReportFilters } from "@/lib/erp/reports/types";
import { ChartFrame, FlowChart, SERIES, TrendChart } from "./charts";
import { ChartSkeleton, Notice, TabHint } from "./widgets";
import { QueryKey } from "@/lib/shared/query-keys";

export function CashTab({ filters }: { filters: ReportFilters }) {
  const bucket = bucketFor(filters.from, filters.to);
  const { data, isLoading } = useQuery({
    queryKey: [QueryKey.ReportCash, filters.from, filters.to, bucket, filters.currency],
    queryFn: () =>
      getCashflow({
        data: { from: filters.from, to: filters.to, bucket, currency: filters.currency },
      }),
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
