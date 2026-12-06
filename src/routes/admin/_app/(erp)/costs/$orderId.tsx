import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Calculator, CircleCheck, PackageMinus, ReceiptText, Save } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { FormError } from "@/components/shared/admin/auth-shell";
import { MoneyField, SelectField, TextField } from "@/components/shared/admin/form-fields";
import { ZoomableThumb } from "@/components/shared/media/zoomable-thumb";
import { useVariantThumbs } from "@/hooks/erp/catalog/use-thumbs";
import { IconButton } from "@/components/shared/admin/icon-button";
import { PageHeader } from "@/components/shared/admin/page-header";
import { RecordUnavailable } from "@/components/shared/admin/record-unavailable";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { ConsumeMaterialDialog } from "@/components/erp/costs/consume-dialog";
import { CostQualityBadge } from "@/components/erp/costs/cost-quality-badge";
import { Button } from "@/components/shared/ui/button";
import { Action, can } from "@/lib/shared/auth/actions";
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
import { CURRENCY, formatMoney, parseEurosToCents } from "@/lib/shared/format";
import { SectionCard } from "@/components/shared/admin/section-card";
import { FormDialog } from "@/components/shared/admin/form-dialog";

const componentOptions = (Object.keys(costComponentLabels) as CostComponent[]).map((key) => ({
  value: key,
  label: costComponentLabels[key],
}));

export const Route = createFileRoute("/admin/_app/(erp)/costs/$orderId")({
  head: adminHead("Custos da encomenda"),
  beforeLoad: ({ context }) => requireAction(context, Action.Costs.View),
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
  const thumbs = useVariantThumbs(result.ok ? result.lines.map((line) => line.variantId) : []);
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
  const manage = can(auth, Action.Costs.Manage);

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
          can(auth, Action.Stock.Adjust) ? (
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
              <div className="flex min-w-0 items-start gap-3">
                <ZoomableThumb
                  url={thumbs[line.variantId]}
                  title={line.description}
                  className="size-14 shrink-0 rounded-lg"
                />
                <div className="min-w-0">
                  <p className="font-medium text-foreground">
                    {line.lineNo}. {line.description}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {line.quantity} un. · estimado{" "}
                    {line.estimatedCents === null
                      ? "por apurar"
                      : formatMoney(line.estimatedCents, CURRENCY)}{" "}
                    · apurado {formatMoney(line.actualCents, CURRENCY)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 text-sm">
                <CostQualityBadge quality={line.quality} />
                <span className="text-foreground">
                  {line.effectiveCents === null ? "—" : formatMoney(line.effectiveCents, CURRENCY)}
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
                        : formatMoney(entry.amountCents, CURRENCY)}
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
                          <Calculator aria-hidden="true" />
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
                  <ReceiptText aria-hidden="true" />
                  Registrar custo
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={line.pendingEntries > 0}
                  onClick={() => void close(line.itemId)}
                >
                  <CircleCheck aria-hidden="true" />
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
    <FormDialog
      open={line !== null}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      icon={ReceiptText}
      title="Registrar custo"
      description={<>{line?.description}</>}
      busy={busy}
      submitLabel="Registrar"
      submitIcon={ReceiptText}
      onSubmit={() => void submit()}
    >
      <div className="space-y-4">
        <SelectField
          id="entry-component"
          label="Componente"
          value={component}
          options={componentOptions}
          onValueChange={(value) => setComponent(value as CostComponent)}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <MoneyField id="entry-amount" label="Valor" value={amount} onValueChange={setAmount} />
          <TextField
            id="entry-note"
            label="Nota"
            maxLength={200}
            value={note}
            onValueChange={setNote}
          />
        </div>
        <FormError message={error} />
      </div>
    </FormDialog>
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
    <FormDialog
      open={entry !== null}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      icon={Calculator}
      title="Apurar custo"
      description={<>{entry?.label}</>}
      busy={busy}
      submitLabel="Salvar"
      submitIcon={Save}
      onSubmit={() => void submit()}
    >
      <MoneyField id="pending-amount" label="Valor" value={amount} onValueChange={setAmount} />
      <FormError message={error} />
    </FormDialog>
  );
}
