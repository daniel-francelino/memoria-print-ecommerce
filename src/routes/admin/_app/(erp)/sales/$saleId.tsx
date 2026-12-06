import { Link, createFileRoute } from "@tanstack/react-router";
import { ShoppingBag, TrendingUp, Undo2 } from "lucide-react";
import { PageHeader } from "@/components/shared/admin/page-header";
import { RecordUnavailable } from "@/components/shared/admin/record-unavailable";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { RefreshSaleCostsCard } from "@/components/erp/costs/cost-cards";
import { ReceivablePanel } from "@/components/erp/payments/receivable-panel";
import { SaleLines } from "@/components/erp/sales/sale-lines";
import { SaleStatusActions } from "@/components/erp/sales/sale-status-actions";
import { SaleStatusBadge } from "@/components/erp/sales/sale-status-badge";
import { Badge } from "@/components/shared/ui/badge";
import { Action, can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { CURRENCY, formatDate, formatMoney } from "@/lib/shared/format";
import { getReceivable } from "@/lib/erp/payments/payments.functions";
import { getSale, listChannels } from "@/lib/erp/sales/sales.functions";
import { SectionCard } from "@/components/shared/admin/section-card";
import { DetailRow } from "@/components/shared/admin/detail-row";

export const Route = createFileRoute("/admin/_app/(erp)/sales/$saleId")({
  head: adminHead("Venda"),
  beforeLoad: ({ context }) => requireAction(context, Action.Sales.View),
  loader: async ({ params }) => ({
    sale: await getSale({ data: { id: params.saleId } }),
    channels: await listChannels(),
    receivable: await getReceivable({ data: { saleId: params.saleId } }),
  }),
  pendingComponent: () => <PageSkeleton />,
  component: SalePage,
});

function SalePage() {
  const { sale: result, channels, receivable } = Route.useLoaderData();
  const auth = useAuth();

  if (!result.ok) {
    return (
      <RecordUnavailable
        title="Venda indisponível"
        message={result.message}
        backTo="/admin/sales"
        backLabel="Voltar às vendas"
      />
    );
  }

  const { sale } = result;
  const channelName = channels.ok
    ? (channels.channels.find((item) => item.key === sale.channel)?.name ?? sale.channel)
    : sale.channel;
  const account = receivable.ok ? receivable.receivable : null;
  const money = (cents: number) => formatMoney(cents, sale.currency);
  const costComparable = sale.currency === CURRENCY;

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <PageHeader
        title={`${sale.number} · ${sale.customer?.name ?? "Venda anónima"}`}
        description={`${formatDate(sale.saleDate)} · ${channelName}${sale.channelRef ? ` (${sale.channelRef})` : ""}`}
        breadcrumbs={[
          { label: "Operação" },
          { label: "Vendas", to: "/admin/sales" },
          { label: sale.number },
        ]}
        actions={
          <>
            <SaleStatusBadge status={sale.status} />
            <SaleStatusActions sale={sale} />
          </>
        }
      />

      {sale.voidReason ? (
        <SectionCard padding="sm" as="p" className="text-sm text-foreground">
          Anulada: {sale.voidReason}. O que já foi recebido continua registrado; o estoque não é
          reposto automaticamente.
        </SectionCard>
      ) : null}

      <SectionCard className="space-y-3">
        <h2 className="flex items-center gap-2 heading-card text-foreground">
          <ShoppingBag className="size-5 text-argila" aria-hidden="true" />
          Linhas
        </h2>
        <SaleLines items={sale.items} currency={sale.currency} />

        <dl className="space-y-1 text-sm">
          <DetailRow label="Subtotal" value={money(sale.subtotalCents)} />
          {sale.discountCents > 0 ? (
            <DetailRow label="Desconto" value={`−${money(sale.discountCents)}`} />
          ) : null}
          {sale.shippingCents > 0 ? (
            <DetailRow label="Frete" value={money(sale.shippingCents)} />
          ) : null}
          <DetailRow label="Total" value={money(sale.totalCents)} emphasis="strong" />
          {sale.returnedCents > 0 ? (
            <>
              <DetailRow label="Devolvido" value={`−${money(sale.returnedCents)}`} />
              <DetailRow
                label="Total líquido"
                value={money(sale.totalCents - sale.returnedCents)}
                emphasis="strong"
              />
            </>
          ) : null}
        </dl>
        {sale.zeroReason ? (
          <p className="text-sm text-muted-foreground">Valor zero: {sale.zeroReason}</p>
        ) : null}
        {sale.order ? (
          <p className="text-sm text-muted-foreground">
            Gerada pela encomenda{" "}
            <Link
              to="/admin/orders/$orderId"
              params={{ orderId: sale.order.id }}
              className="underline underline-offset-2"
            >
              {sale.order.number}
            </Link>
            .
          </p>
        ) : null}
      </SectionCard>

      {sale.margin ? (
        <SectionCard className="text-sm">
          <h2 className="flex items-center gap-2 heading-card text-foreground">
            <TrendingUp className="size-5 text-argila" aria-hidden="true" />
            Margem
          </h2>
          <p className="mt-2 text-foreground">
            Custo{" "}
            {sale.margin.costCents === null
              ? costComparable
                ? "por apurar"
                : "não comparável"
              : formatMoney(sale.margin.costCents, CURRENCY)}{" "}
            · margem{" "}
            {sale.margin.marginCents === null ? "não comparável" : money(sale.margin.marginCents)}
            {sale.margin.provisional ? (
              <Badge variant="secondary" className="ml-2">
                Provisória
              </Badge>
            ) : null}
          </p>
          {sale.order && can(auth, Action.Costs.Manage) ? (
            <RefreshSaleCostsCard saleId={sale.id} />
          ) : null}
        </SectionCard>
      ) : null}

      {account ? <ReceivablePanel receivable={account} title={sale.number} /> : null}

      {sale.returns.length > 0 ? (
        <SectionCard className="space-y-2">
          <h2 className="flex items-center gap-2 heading-card text-foreground">
            <Undo2 className="size-5 text-argila" aria-hidden="true" />
            Devoluções
          </h2>
          <ul className="space-y-1 text-sm">
            {sale.returns.map((item) => (
              <li key={item.id} className="flex flex-wrap justify-between gap-2">
                <span className="text-foreground">
                  {formatDate(item.createdAt)} — {item.reason}
                  {item.restocked ? " (artigos repostos em estoque)" : ""}
                </span>
                <span className="text-muted-foreground">−{money(item.creditCents)}</span>
              </li>
            ))}
          </ul>
        </SectionCard>
      ) : null}
    </div>
  );
}
