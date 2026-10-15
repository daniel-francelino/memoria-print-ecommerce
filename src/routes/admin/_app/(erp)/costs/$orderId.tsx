import { createFileRoute, useRouter } from "@tanstack/react-router";
import { ArrowLeft, Calculator, PackageMinus, ReceiptText, Save } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/shared/admin/auth-shell";
import { IconButton } from "@/components/shared/admin/icon-button";
import { PageHeader } from "@/components/shared/admin/page-header";
import { RecordUnavailable } from "@/components/shared/admin/record-unavailable";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { ConsumeMaterialDialog } from "@/components/erp/costs/consume-dialog";
import { CostQualityBadge } from "@/components/erp/costs/cost-quality-badge";
import { Button } from "@/components/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { Input } from "@/components/shared/ui/input";
import { Label } from "@/components/shared/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shared/ui/select";
import { can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";
import {
  addCostEntry,
  closeItemCost,
  getOrderCosts,
  setCostEntryAmount,
} from "@/lib/erp/costs/costs.functions";
import { costEntrySchema, entryAmountSchema } from "@/lib/erp/costs/schemas";
import { costComponentLabels, type CostComponent, type OrderLineCost } from "@/lib/erp/costs/types";
import { formatMoney, parseEurosToCents } from "@/lib/shared/format";
import { SectionCard } from "@/components/shared/admin/section-card";

export const Route = createFileRoute("/admin/_app/(erp)/costs/$orderId")({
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
      <RecordUnavailable
        title="Custos indisponíveis"
        message={result.message}
        backTo="/admin/costs"
        backLabel="Voltar aos custos"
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
            <IconButton
              variant="outline"
              label="Consumir material"
              icon={PackageMinus}
              onClick={() => setConsuming(true)}
            />
          ) : null
        }
      />

      <ul className="space-y-3">
        {lines.map((line) => (
          <SectionCard as="li" className="space-y-3" key={line.itemId}>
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
                <CostQualityBadge quality={line.quality} />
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
                      {entry.fromStock ? " (consumo de estoque)" : ""}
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
                  Registrar custo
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
          </SectionCard>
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
    toast.success("Custo registrado.");
    setAmount("");
    setNote("");
    onClose();
    await onDone();
  }

  return (
    <Dialog open={line !== null} onOpenChange={(next) => !busy && !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ReceiptText className="size-5 text-muted-foreground" aria-hidden="true" />
            Registrar custo
          </DialogTitle>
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
              <Label htmlFor="entry-amount">Valor </Label>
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
            <ArrowLeft aria-hidden="true" /> Voltar{" "}
          </Button>
          <Button type="button" loading={busy} onClick={() => void submit()} loadingLabel="Registrando…">
            <ReceiptText aria-hidden="true" />
            Registrar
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
          <DialogTitle className="flex items-center gap-2">
            <Calculator className="size-5 text-muted-foreground" aria-hidden="true" />
            Apurar custo
          </DialogTitle>
          <DialogDescription>{entry?.label}</DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="pending-amount">Valor </Label>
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
            <ArrowLeft aria-hidden="true" /> Voltar{" "}
          </Button>
          <Button type="button" loading={busy} onClick={() => void submit()} loadingLabel="Salvando…">
            <Save aria-hidden="true" />
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
