import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowRight, ChartNoAxesColumn } from "lucide-react";

import {
  BlockEmpty,
  BlockError,
  BlockSkeleton,
  DashboardBlock,
  LIVE,
} from "@/components/erp/dashboard/dashboard-block";
import { ZoomableThumb } from "@/components/shared/media/zoomable-thumb";
import { useProductThumbs } from "@/hooks/erp/catalog/use-thumbs";
import { formatMoney } from "@/lib/shared/format";
import { todayLisbon } from "@/lib/erp/reports/dates";
import { getTopItems } from "@/lib/erp/reports/reports.functions";

/** The five products that sold the most this month, by net revenue (same query as the reports). */
export function TopItems() {
  const to = todayLisbon();
  const from = `${to.slice(0, 8)}01`;
  const query = useQuery({
    queryKey: ["dashboard", "top-items", from, to],
    queryFn: () =>
      getTopItems({
        data: { from, to, group: "product", order: "revenue", page: 1, pageSize: 5 },
      }),
    ...LIVE,
  });

  const rows = query.data?.ok ? query.data.rows : [];
  // Rows are grouped by product, so each key is the id of the product.
  const thumbs = useProductThumbs(rows.map((item) => item.key));

  const title = "Mais vendidos do mês";
  if (query.isPending) {
    return (
      <DashboardBlock id="dash-top" title={title}>
        <BlockSkeleton rows={5} height="h-12" stack />
      </DashboardBlock>
    );
  }
  if (!query.data?.ok) {
    return (
      <DashboardBlock id="dash-top" title={title}>
        <BlockError
          message={query.data?.message ?? "Não foi possível carregar este bloco."}
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
        />
      </DashboardBlock>
    );
  }

  return (
    <DashboardBlock
      id="dash-top"
      title={title}
      action={
        <Link
          to="/admin/reports"
          search={{ area: "products", from, to }}
          className="inline-flex items-center gap-1 text-sm text-primary underline-offset-4 hover:underline"
        >
          Ver relatório <ArrowRight className="size-3.5" aria-hidden="true" />
        </Link>
      }
    >
      {rows.length === 0 ? (
        <BlockEmpty icon={ChartNoAxesColumn} className="min-h-48">
          Ainda não há vendas este mês.
        </BlockEmpty>
      ) : (
        <ol className="divide-y divide-border rounded-2xl border border-border bg-card">
          {rows.map((item, index) => (
            <li key={item.key} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <span className="w-5 text-muted-foreground">{index + 1}.</span>
              <ZoomableThumb
                url={thumbs[item.key]}
                title={item.label}
                className="size-10 shrink-0 rounded-md"
              />
              <span className="min-w-0 flex-1 truncate text-foreground">{item.label}</span>
              <span className="shrink-0 text-muted-foreground">{item.units} un.</span>
              <span className="w-24 shrink-0 text-right font-medium text-foreground">
                {formatMoney(item.revenueCents)}
              </span>
            </li>
          ))}
        </ol>
      )}
    </DashboardBlock>
  );
}
