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
import { can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { formatDate, formatMoney } from "@/lib/shared/format";
import { getReceivable } from "@/lib/erp/payments/payments.functions";
import { getSale, listChannels } from "@/lib/erp/sales/sales.functions";

export const Route = createFileRoute("/admin/_app/(erp)/sales/$saleId")({
  head: adminHead("Venda"),
  beforeLoad: ({ context }) => requireAction(context, "sales.view"),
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
        <p className="rounded-2xl border border-border bg-card p-4 text-sm text-foreground">
          Anulada: {sale.voidReason}. O que já foi recebido continua registrado; o estoque não é
          reposto automaticamente.
        </p>
      ) : null}

      <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
        <h2 className="flex items-center gap-2 font-display text-xl text-foreground">
          <ShoppingBag className="size-5 text-argila" aria-hidden="true" />
          Linhas
        </h2>
        <SaleLines items={sale.items} />

        <dl className="space-y-1 text-sm">
          <Row label="Subtotal" value={formatMoney(sale.subtotalCents)} />
          {sale.discountCents > 0 ? (
            <Row label="Desconto" value={`−${formatMoney(sale.discountCents)}`} />
          ) : null}
          {sale.shippingCents > 0 ? (
            <Row label="Frete" value={formatMoney(sale.shippingCents)} />
          ) : null}
          <Row label="Total" value={formatMoney(sale.totalCents)} strong />
          {sale.returnedCents > 0 ? (
            <>
              <Row label="Devolvido" value={`−${formatMoney(sale.returnedCents)}`} />
              <Row
                label="Total líquido"
                value={formatMoney(sale.totalCents - sale.returnedCents)}
                strong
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
      </section>

      {sale.margin ? (
        <section className="rounded-2xl border border-border bg-card p-5 text-sm">
          <h2 className="flex items-center gap-2 font-display text-xl text-foreground">
            <TrendingUp className="size-5 text-argila" aria-hidden="true" />
            Margem
          </h2>
          <p className="mt-2 text-foreground">
            Custo{" "}
            {sale.margin.costCents === null ? "por apurar" : formatMoney(sale.margin.costCents)} ·
            margem {formatMoney(sale.margin.marginCents)}
            {sale.margin.provisional ? (
              <Badge variant="secondary" className="ml-2">
                Provisória
              </Badge>
            ) : null}
          </p>
          {sale.order && can(auth, "costs.manage") ? (
            <RefreshSaleCostsCard saleId={sale.id} />
          ) : null}
        </section>
      ) : null}

      {account ? <ReceivablePanel receivable={account} title={sale.number} /> : null}

      {sale.returns.length > 0 ? (
        <section className="space-y-2 rounded-2xl border border-border bg-card p-5">
          <h2 className="flex items-center gap-2 font-display text-xl text-foreground">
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
                <span className="text-muted-foreground">−{formatMoney(item.creditCents)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div
      className={
        strong
          ? "flex justify-between text-base font-medium text-foreground"
          : "flex justify-between"
      }
    >
      <dt className={strong ? "" : "text-muted-foreground"}>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
