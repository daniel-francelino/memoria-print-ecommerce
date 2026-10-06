import { Link, createFileRoute } from "@tanstack/react-router";

import { PageHeader } from "@/components/admin/page-header";
import { RecordUnavailable } from "@/components/admin/record-unavailable";
import { PageSkeleton } from "@/components/admin/skeletons";
import { RefreshSaleCostsCard } from "@/components/costs/cost-cards";
import { ReceivablePanel } from "@/components/payments/receivable-panel";
import { SaleStatusActions } from "@/components/sales/sale-status-actions";
import { SaleStatusBadge } from "@/components/sales/sale-status-badge";
import { Badge } from "@/components/ui/badge";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { formatDate, formatMoney } from "@/lib/format";
import { getReceivable } from "@/lib/payments/payments.functions";
import { getSale, listChannels } from "@/lib/sales/sales.functions";
import { costQualityLabels, lineNetCents } from "@/lib/sales/types";

export const Route = createFileRoute("/admin/_app/sales/$saleId")({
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
          Anulada: {sale.voidReason}. O que já foi recebido continua registado; o stock não é
          reposto automaticamente.
        </p>
      ) : null}

      <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
        <h2 className="font-display text-xl text-foreground">Linhas</h2>
        <ul className="space-y-2">
          {sale.items.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background p-3 text-sm"
            >
              <span className="min-w-0">
                <span className="block text-foreground">
                  {item.quantity}× {item.description}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {item.sku} · {formatMoney(item.unitPriceCents)} cada
                  {item.discountCents ? ` · desconto ${formatMoney(item.discountCents)}` : ""}
                  {item.returned ? ` · devolvidos ${item.returned}` : ""}
                </span>
              </span>
              <span className="text-right">
                <span className="block text-foreground">{formatMoney(lineNetCents(item))}</span>
                {item.costQuality ? (
                  <span className="block text-xs text-muted-foreground">
                    Custo {item.costCents === null ? "por apurar" : formatMoney(item.costCents)} ·{" "}
                    {costQualityLabels[item.costQuality]}
                  </span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>

        <dl className="space-y-1 text-sm">
          <Row label="Subtotal" value={formatMoney(sale.subtotalCents)} />
          {sale.discountCents > 0 ? (
            <Row label="Desconto" value={`−${formatMoney(sale.discountCents)}`} />
          ) : null}
          {sale.shippingCents > 0 ? (
            <Row label="Portes" value={formatMoney(sale.shippingCents)} />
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
          <h2 className="font-display text-xl text-foreground">Margem</h2>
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
          <h2 className="font-display text-xl text-foreground">Devoluções</h2>
          <ul className="space-y-1 text-sm">
            {sale.returns.map((item) => (
              <li key={item.id} className="flex flex-wrap justify-between gap-2">
                <span className="text-foreground">
                  {formatDate(item.createdAt)} — {item.reason}
                  {item.restocked ? " (artigos repostos em stock)" : ""}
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
