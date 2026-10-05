import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/admin/auth-shell";
import { EmptyState } from "@/components/admin/empty-state";
import { PageHeader } from "@/components/admin/page-header";
import { PageSkeleton } from "@/components/admin/skeletons";
import { RefreshSaleCostsCard } from "@/components/costs/cost-cards";
import { ReceivablePanel } from "@/components/payments/receivable-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { formatDate, formatMoney } from "@/lib/format";
import { getReceivable } from "@/lib/payments/payments.functions";
import { returnSchema, voidSaleSchema } from "@/lib/sales/schemas";
import { getSale, listChannels, registerSaleReturn, voidSale } from "@/lib/sales/sales.functions";
import {
  costQualityLabels,
  lineNetCents,
  saleStatusLabels,
  type SaleDetail,
} from "@/lib/sales/types";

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
      <EmptyState
        title="Venda indisponível"
        description={result.message}
        action={
          <Button asChild>
            <Link to="/admin/sales">Voltar às vendas</Link>
          </Button>
        }
      />
    );
  }

  const { sale } = result;
  const channelName = channels.ok
    ? (channels.channels.find((item) => item.key === sale.channel)?.name ?? sale.channel)
    : sale.channel;
  const account = receivable.ok ? receivable.receivable : null;
  const active = sale.status === "confirmed";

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
          <Badge variant={active ? "outline" : "destructive"}>
            {saleStatusLabels[sale.status]}
          </Badge>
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

      {active && can(auth, "sales.void") ? <SaleActions sale={sale} /> : null}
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

function SaleActions({ sale }: { sale: SaleDetail }) {
  const auth = useAuth();
  const router = useRouter();
  const [returning, setReturning] = useState(false);
  const [voiding, setVoiding] = useState(false);
  const [reason, setReason] = useState("");
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [restock, setRestock] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(() => crypto.randomUUID());

  const returnable = sale.items.filter((item) => item.quantity - item.returned > 0);

  async function submitReturn() {
    if (busy) return;
    setError(null);
    const items = returnable
      .map((item) => ({ itemId: item.id, quantity: Number(quantities[item.id] ?? 0) }))
      .filter((item) => item.quantity > 0);
    const parsed = returnSchema.safeParse({
      saleId: sale.id,
      items,
      reason,
      restock,
      idempotencyKey: attempt,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Verifique os dados.");
      return;
    }
    setBusy(true);
    const result = await registerSaleReturn({ data: parsed.data });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    toast.success("Devolução registada.");
    setReturning(false);
    setAttempt(crypto.randomUUID());
    await router.invalidate();
  }

  async function submitVoid() {
    if (busy) return;
    setError(null);
    const parsed = voidSaleSchema.safeParse({ id: sale.id, reason });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Indique o motivo.");
      return;
    }
    setBusy(true);
    const result = await voidSale({ data: parsed.data });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    toast.success("Venda anulada.");
    setVoiding(false);
    await router.invalidate();
  }

  return (
    <div className="flex flex-wrap gap-2">
      {returnable.length > 0 ? (
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setReason("");
            setQuantities({});
            setRestock(false);
            setError(null);
            setReturning(true);
          }}
        >
          Registar devolução
        </Button>
      ) : null}
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          setReason("");
          setError(null);
          setVoiding(true);
        }}
      >
        Anular venda
      </Button>

      <Dialog open={returning} onOpenChange={(next) => !busy && setReturning(next)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Devolução em {sale.number}</DialogTitle>
            <DialogDescription>
              A devolução reduz o valor devido. Só volta ao stock o que for recebido fisicamente e
              puder ser vendido de novo.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {returnable.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 text-sm"
              >
                <span>
                  {item.description} (devolvíveis: {item.quantity - item.returned})
                </span>
                <Input
                  aria-label={`Quantidade a devolver de ${item.description}`}
                  className="h-8 w-20"
                  inputMode="numeric"
                  value={quantities[item.id] ?? ""}
                  onChange={(event) =>
                    setQuantities((current) => ({ ...current, [item.id]: event.target.value }))
                  }
                />
              </div>
            ))}
            <div className="space-y-1.5">
              <Label htmlFor="return-reason">Motivo</Label>
              <Textarea
                id="return-reason"
                rows={2}
                maxLength={300}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </div>
            {can(auth, "stock.adjust") ? (
              <label className="flex items-center gap-2 text-sm text-foreground">
                <input
                  type="checkbox"
                  checked={restock}
                  onChange={(event) => setRestock(event.target.checked)}
                />
                Recebi os artigos e podem voltar ao stock
              </label>
            ) : null}
            <FormError message={error} />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setReturning(false)}
            >
              Cancelar
            </Button>
            <Button type="button" disabled={busy} onClick={() => void submitReturn()}>
              {busy ? "A registar…" : "Registar devolução"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={voiding} onOpenChange={(next) => !busy && setVoiding(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Anular {sale.number}</DialogTitle>
            <DialogDescription>
              O registo fica preservado. O dinheiro já recebido continua registado e passa a «por
              devolver». O stock não é reposto: se os artigos voltarem, registe uma devolução.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="void-reason">Motivo</Label>
            <Textarea
              id="void-reason"
              rows={3}
              maxLength={300}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </div>
          <FormError message={error} />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setVoiding(false)}
            >
              Voltar
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busy}
              onClick={() => void submitVoid()}
            >
              {busy ? "A anular…" : "Anular venda"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
