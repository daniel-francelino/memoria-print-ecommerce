import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/admin/auth-shell";
import { EmptyState } from "@/components/admin/empty-state";
import { PageHeader } from "@/components/admin/page-header";
import { PageSkeleton } from "@/components/admin/skeletons";
import { ConsumeMaterialDialog } from "@/components/costs/consume-dialog";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import {
  addCostEntry,
  closeItemCost,
  getOrderCosts,
  setCostEntryAmount,
} from "@/lib/costs/costs.functions";
import { costEntrySchema, entryAmountSchema } from "@/lib/costs/schemas";
import { costComponentLabels, type CostComponent, type OrderLineCost } from "@/lib/costs/types";
import { formatMoney, parseEurosToCents } from "@/lib/format";
import { costQualityLabels } from "@/lib/sales/types";

export const Route = createFileRoute("/admin/_app/costs/$orderId")({
  head: adminHead("Custos da encomenda"),
  beforeLoad: ({ context }) => requireAction(context, "costs.view"),
  loader: ({ params }) => getOrderCosts({ data: { orderId: params.orderId } }),
  pendingComponent: () => <PageSkeleton />,
  component: OrderCostsPage,
});

function OrderCostsPage() {
  const result = Route.useLoaderData();
  const auth = useAuth();
  const router = useRouter();
  const [consuming, setConsuming] = useState(false);
  const [entryFor, setEntryFor] = useState<OrderLineCost | null>(null);
  const [pending, setPending] = useState<{ id: string; label: string } | null>(null);

  if (!result.ok) {
    return (
      <EmptyState
        title="Custos indisponíveis"
        description={result.message}
        action={
          <Button asChild>
            <Link to="/admin/costs">Voltar aos custos</Link>
          </Button>
        }
      />
    );
  }

  const { order, lines } = result;
  const manage = can(auth, "costs.manage");

  async function close(itemId: string) {
    const outcome = await closeItemCost({ data: { orderItemId: itemId } });
    if (!outcome.ok) {
      toast.error(outcome.message);
      return;
    }
    toast.success("Custo da linha fechado.");
    await router.invalidate();
  }

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <PageHeader
        title={`Custos de ${order.number}`}
        description="O custo estimado é substituído pelo apurado quando a linha é fechada. Nunca se somam os dois."
        breadcrumbs={[
          { label: "Finanças" },
          { label: "Custos", to: "/admin/costs" },
          { label: order.number },
        ]}
        actions={
          can(auth, "stock.adjust") ? (
            <Button type="button" variant="outline" onClick={() => setConsuming(true)}>
              Consumir material
            </Button>
          ) : null
        }
      />

      <ul className="space-y-3">
        {lines.map((line) => (
          <li key={line.itemId} className="space-y-3 rounded-2xl border border-border bg-card p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-medium text-foreground">
                  {line.lineNo}. {line.description}
                </p>
                <p className="text-sm text-muted-foreground">
                  {line.quantity} un. · estimado{" "}
                  {line.estimatedCents === null ? "por apurar" : formatMoney(line.estimatedCents)} ·
                  apurado {formatMoney(line.actualCents)}
                </p>
              </div>
              <div className="flex items-center gap-2 text-sm">
                <Badge variant={line.closed ? "outline" : "secondary"}>
                  {costQualityLabels[line.quality]}
                </Badge>
                <span className="text-foreground">
                  {line.effectiveCents === null ? "—" : formatMoney(line.effectiveCents)}
                </span>
              </div>
            </div>

            {line.entries.length > 0 ? (
              <ul className="space-y-1 text-sm">
                {line.entries.map((entry) => (
                  <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-foreground">
                      {costComponentLabels[entry.component]}
                      {entry.note ? ` · ${entry.note}` : ""}
                      {entry.quantity !== null ? ` · ${entry.quantity}` : ""}
                      {entry.fromStock ? " (consumo de stock)" : ""}
                    </span>
                    <span className="flex items-center gap-2 text-muted-foreground">
                      {entry.amountCents === null
                        ? "Custo por apurar"
                        : formatMoney(entry.amountCents)}
                      {entry.amountCents === null && manage ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setPending({
                              id: entry.id,
                              label: entry.note ?? costComponentLabels[entry.component],
                            })
                          }
                        >
                          Apurar
                        </Button>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}

            {manage && !line.closed ? (
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => setEntryFor(line)}>
                  Registar custo
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={line.pendingEntries > 0}
                  onClick={() => void close(line.itemId)}
                >
                  Fechar custo da linha
                </Button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>

      <p className="text-sm text-muted-foreground">
        Despesas de produção externa atribuídas a esta encomenda (em «Despesas») contam aqui assim
        que forem confirmadas.
      </p>

      <EntryDialog
        line={entryFor}
        onClose={() => setEntryFor(null)}
        onDone={() => router.invalidate()}
      />
      <PendingDialog
        entry={pending}
        onClose={() => setPending(null)}
        onDone={() => router.invalidate()}
      />
      <ConsumeMaterialDialog
        open={consuming}
        onOpenChange={setConsuming}
        lines={lines.map((line) => ({
          id: line.itemId,
          label: `${line.lineNo}. ${line.description}`,
        }))}
        showCost
        onDone={() => router.invalidate()}
      />
    </div>
  );
}

function EntryDialog({
  line,
  onClose,
  onDone,
}: {
  line: OrderLineCost | null;
  onClose: () => void;
  onDone: () => void | Promise<void>;
}) {
  const [component, setComponent] = useState<CostComponent>("labor");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (busy || !line) return;
    setError(null);
    const parsed = costEntrySchema.safeParse({
      orderItemId: line.itemId,
      component,
      amountCents: parseEurosToCents(amount) ?? Number.NaN,
      ...(note.trim() ? { note } : {}),
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Verifique os valores.");
      return;
    }
    setBusy(true);
    const result = await addCostEntry({ data: parsed.data });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    toast.success("Custo registado.");
    setAmount("");
    setNote("");
    onClose();
    await onDone();
  }

  return (
    <Dialog open={line !== null} onOpenChange={(next) => !busy && !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Registar custo</DialogTitle>
          <DialogDescription>{line?.description}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="entry-component">Componente</Label>
            <Select
              value={component}
              onValueChange={(value) => setComponent(value as CostComponent)}
            >
              <SelectTrigger id="entry-component">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(costComponentLabels) as CostComponent[]).map((key) => (
                  <SelectItem key={key} value={key}>
                    {costComponentLabels[key]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="entry-amount">Valor (€)</Label>
              <Input
                id="entry-amount"
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="entry-note">Nota</Label>
              <Input
                id="entry-note"
                maxLength={200}
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </div>
          </div>
          <FormError message={error} />
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            Cancelar
          </Button>
          <Button type="button" disabled={busy} onClick={() => void submit()}>
            {busy ? "A registar…" : "Registar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PendingDialog({
  entry,
  onClose,
  onDone,
}: {
  entry: { id: string; label: string } | null;
  onClose: () => void;
  onDone: () => void | Promise<void>;
}) {
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (busy || !entry) return;
    setError(null);
    const parsed = entryAmountSchema.safeParse({
      entryId: entry.id,
      amountCents: parseEurosToCents(amount) ?? Number.NaN,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Verifique o valor.");
      return;
    }
    setBusy(true);
    const result = await setCostEntryAmount({ data: parsed.data });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    toast.success("Custo apurado.");
    setAmount("");
    onClose();
    await onDone();
  }

  return (
    <Dialog open={entry !== null} onOpenChange={(next) => !busy && !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Apurar custo</DialogTitle>
          <DialogDescription>{entry?.label}</DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="pending-amount">Valor (€)</Label>
          <Input
            id="pending-amount"
            inputMode="decimal"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </div>
        <FormError message={error} />
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            Cancelar
          </Button>
          <Button type="button" disabled={busy} onClick={() => void submit()}>
            {busy ? "A guardar…" : "Guardar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
