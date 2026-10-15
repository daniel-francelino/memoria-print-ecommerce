import { useRouter } from "@tanstack/react-router";
import { ArrowLeft, PackagePlus, PenLine, Save, Send, ShoppingBasket, Trash2 } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/shared/admin/auth-shell";
import { FieldGroup } from "@/components/shared/admin/field-group";
import { EmptyState } from "@/components/shared/admin/empty-state";
import {
  MoneyField,
  NumberField,
  SelectField,
  TextAreaField,
  TextField,
} from "@/components/shared/admin/form-fields";
import { IconButton } from "@/components/shared/admin/icon-button";
import { InfoTip } from "@/components/shared/admin/info-tip";
import { StockItemPicker } from "@/components/erp/purchases/stock-item-picker";
import { Button } from "@/components/shared/ui/button";
import { DatePickerField } from "@/components/shared/ui/date-picker-field";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { useFormSubmit } from "@/hooks/shared/use-form-submit";
import { bypassUnsavedGuard, useUnsavedChanges } from "@/hooks/shared/use-unsaved-changes";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { centsToEurosInput, formatMoney, parseEurosToCents } from "@/lib/shared/format";
import { createReceivedPurchase, savePurchase } from "@/lib/erp/purchases/purchases.functions";
import { createReceivedSchema, savePurchaseSchema } from "@/lib/erp/purchases/schemas";
import {
  placedViaLabels,
  type LineDraft,
  type PlacedVia,
  type PurchasableItem,
  type PurchaseDetail,
  type SupplierItem,
  type SupplierOption,
  PurchaseState,
} from "@/lib/erp/purchases/types";
import { todayLisbon } from "@/lib/erp/reports/dates";
import { SectionCard } from "@/components/shared/admin/section-card";

const NO_VIA = "none";
const decimal = (text: string) => Number(text.trim().replace(",", "."));
const key = () => crypto.randomUUID();

const draftOf = (purchase: PurchaseDetail): LineDraft[] =>
  purchase.lines.map((line) => ({
    key: line.id,
    stockItemId: line.stockItemId,
    supplierItemId: line.supplierItemId,
    description: line.description,
    unitLabel: line.unitLabel,
    unitFactor: String(line.unitFactor),
    quantity: String(line.quantity).replace(".", ","),
    price: centsToEurosInput(line.unitPriceCents),
  }));

const addDays = (date: string, days: number) =>
  new Date(new Date(`${date}T00:00:00Z`).getTime() + days * 86_400_000).toISOString().slice(0, 10);

/**
 * A purchase being prepared: supplier, dates, lines and shipping. In "received" mode it records a
 * purchase made and received at once (bought in the shop), which goes straight to the stock.
 */
export function PurchaseForm({
  purchase,
  suppliers,
  initialSupplierId,
  mode = "draft",
  initialLines,
}: {
  purchase?: PurchaseDetail;
  suppliers: SupplierOption[];
  initialSupplierId?: string | undefined;
  mode?: "draft" | "received";
  initialLines?: LineDraft[];
}) {
  const router = useRouter();
  const auth = useAuth();
  const form = useFormSubmit();
  const received = mode === PurchaseState.Received;
  const today = todayLisbon();

  const [supplierId, setSupplierId] = useState(purchase?.supplierId ?? initialSupplierId ?? "");
  const [expectedOn, setExpectedOn] = useState(purchase?.expectedOn ?? "");
  const [receivedOn, setReceivedOn] = useState(today);
  const [via, setVia] = useState<string>(purchase?.placedVia ?? NO_VIA);
  const [reference, setReference] = useState(purchase?.supplierRef ?? "");
  const [shipping, setShipping] = useState(
    purchase && purchase.shippingCents > 0 ? centsToEurosInput(purchase.shippingCents) : "",
  );
  const [notes, setNotes] = useState(purchase?.notes ?? "");
  const [lines, setLines] = useState<LineDraft[]>(
    purchase ? draftOf(purchase) : (initialLines ?? []),
  );
  const [picking, setPicking] = useState(false);
  const [idempotencyKey] = useState(key);

  const initialDraft = useRef({
    supplierId: purchase?.supplierId ?? initialSupplierId ?? "",
    expectedOn: purchase?.expectedOn ?? "",
    receivedOn: today,
    via: purchase?.placedVia ?? NO_VIA,
    reference: purchase?.supplierRef ?? "",
    shipping:
      purchase && purchase.shippingCents > 0 ? centsToEurosInput(purchase.shippingCents) : "",
    notes: purchase?.notes ?? "",
    lines: purchase ? draftOf(purchase) : (initialLines ?? []),
  });

  const supplier = suppliers.find((item) => item.id === supplierId);
  const total =
    lines.reduce((sum, line) => {
      const qty = decimal(line.quantity);
      const price = parseEurosToCents(line.price);
      return (
        sum + (Number.isFinite(qty) && typeof price === "number" ? Math.round(qty * price) : 0)
      );
    }, 0) + (parseEurosToCents(shipping) || 0);

  const dirty =
    JSON.stringify({
      supplierId,
      expectedOn,
      receivedOn,
      via,
      reference,
      shipping,
      notes,
      lines,
    }) !== JSON.stringify(initialDraft.current);
  useUnsavedChanges(dirty && !form.busy);

  function changeSupplier(next: string) {
    setSupplierId(next);
    const lead = suppliers.find((item) => item.id === next)?.leadTimeDays;
    if (!received && !expectedOn && lead !== null && lead !== undefined) {
      setExpectedOn(addDays(today, lead));
    }
  }

  function patchLine(lineKey: string, change: Partial<LineDraft>) {
    setLines((current) =>
      current.map((line) => (line.key === lineKey ? { ...line, ...change } : line)),
    );
  }

  function addFromItem(item: PurchasableItem, offer: SupplierItem | null) {
    if (offer && !supplierId) changeSupplier(offer.supplierId);
    setLines((current) => [
      ...current,
      {
        key: key(),
        stockItemId: item.id,
        supplierItemId: offer?.id ?? null,
        description: offer?.name ?? item.name,
        unitLabel: offer?.unitLabel ?? "unidade",
        unitFactor: String(offer?.unitFactor ?? 1),
        quantity: String(offer?.minOrderQty ?? 1),
        price: centsToEurosInput(offer?.priceCents),
      },
    ]);
    setPicking(false);
  }

  const payload = () => {
    const shippingCents = shipping.trim() === "" ? 0 : (parseEurosToCents(shipping) ?? Number.NaN);
    return {
      supplierId,
      placedVia: via === NO_VIA ? null : (via as PlacedVia),
      supplierRef: reference,
      shippingCents,
      notes,
      lines: lines.map((line) => ({
        stockItemId: line.stockItemId,
        supplierItemId: line.supplierItemId,
        description: line.description,
        unitLabel: line.unitLabel,
        unitFactor: decimal(line.unitFactor),
        quantity: decimal(line.quantity),
        unitPriceCents:
          line.price.trim() === "" ? null : (parseEurosToCents(line.price) ?? Number.NaN),
      })),
    };
  };

  function save(order: boolean) {
    void form.submit(
      savePurchaseSchema,
      {
        ...payload(),
        ...(purchase ? { id: purchase.id, version: purchase.version } : {}),
        expectedOn: expectedOn || null,
        order,
      },
      (data) => savePurchase({ data }),
      async (result) => {
        toast.success(order ? "Compra pedida." : "Rascunho salvo.");
        bypassUnsavedGuard();
        if (purchase) {
          await router.invalidate();
          return;
        }
        await router.navigate({
          to: "/admin/purchases/$purchaseId",
          params: { purchaseId: result.id },
        });
      },
    );
  }

  function saveReceived(event: FormEvent) {
    event.preventDefault();
    void form.submit(
      createReceivedSchema,
      { ...payload(), receivedOn, idempotencyKey },
      (data) => createReceivedPurchase({ data }),
      async (result) => {
        toast.success("Compra registrada e material recebido.");
        bypassUnsavedGuard();
        await router.navigate({
          to: "/admin/purchases/$purchaseId",
          params: { purchaseId: result.id },
        });
      },
    );
  }

  const disabled = form.busy;
  const canOrder = can(auth, "supply.manage");

  return (
    <>
      <SectionCard
        as="form"
        className="space-y-6"
        ref={form.formRef}
        onSubmit={
          received
            ? saveReceived
            : (event) => {
                event.preventDefault();
                save(false);
              }
        }
        noValidate
      >
        <FieldGroup legend="Compra" hideLegend disabled={disabled}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <SelectField
                id="purchase-supplier"
                label="Fornecedor"
                required
                value={supplierId}
                onValueChange={changeSupplier}
                placeholder="Escolher fornecedor"
                options={suppliers.map((item) => ({ value: item.id, label: item.name }))}
                error={form.errors["supplierId"]}
              />
              {!form.errors["supplierId"] && suppliers.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Ainda não há fornecedores ativos: crie primeiro um em Fornecedores.
                </p>
              ) : null}
            </div>

            {received ? (
              <DatePickerField
                id="purchase-received"
                label="Data da compra"
                required
                value={receivedOn}
                onChange={setReceivedOn}
                error={form.errors["receivedOn"]}
              />
            ) : (
              <DatePickerField
                id="purchase-expected"
                label="Chegada prevista"
                tip={{
                  label: "Sobre a chegada prevista",
                  content:
                    supplier?.leadTimeDays != null
                      ? `Prazo habitual deste fornecedor: ${supplier.leadTimeDays} dias. Deixe vazio se ainda não souber: aparece como «Data por confirmar».`
                      : "Deixe vazio se ainda não souber: aparece como «Data por confirmar».",
                }}
                clearable
                value={expectedOn}
                onChange={setExpectedOn}
                error={form.errors["expectedOn"]}
              />
            )}

            <SelectField
              id="purchase-via"
              label="Como se pede"
              value={via}
              onValueChange={setVia}
              options={[
                { value: NO_VIA, label: "Por indicar" },
                ...Object.entries(placedViaLabels).map(([value, label]) => ({ value, label })),
              ]}
            />
            <TextField
              id="purchase-ref"
              label="Referência do fornecedor"
              tip={{
                label: "Sobre a referência",
                content: "Número do pedido, da fatura ou da encomenda online.",
              }}
              value={reference}
              maxLength={120}
              onValueChange={setReference}
            />
          </div>
        </FieldGroup>

        <section aria-labelledby="purchase-lines" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              id="purchase-lines"
              className="flex items-center gap-2 heading-card text-foreground"
            >
              <ShoppingBasket className="size-5 text-argila" aria-hidden="true" />O que se compra
            </h2>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={disabled}
                onClick={() => setPicking(true)}
              >
                <PackagePlus aria-hidden="true" />
                Item de estoque
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={disabled}
                onClick={() =>
                  setLines((current) => [
                    ...current,
                    {
                      key: key(),
                      stockItemId: null,
                      supplierItemId: null,
                      description: "",
                      unitLabel: "unidade",
                      unitFactor: "1",
                      quantity: "1",
                      price: "",
                    },
                  ])
                }
              >
                <PenLine aria-hidden="true" />
                Linha livre
              </Button>
            </div>
          </div>

          {lines.length === 0 ? (
            <EmptyState
              icon={ShoppingBasket}
              title="Nenhum artigo na compra"
              description="Acrescente o que vai comprar. Uma linha livre serve para o que não se conta no estoque (fita adesiva, cartões de visita…)."
            />
          ) : (
            <ul className="space-y-3">
              {lines.map((line, index) => (
                <li
                  key={line.key}
                  className="space-y-2 rounded-xl border border-border bg-background p-3"
                >
                  <p className="text-xs text-muted-foreground">
                    Linha {index + 1}
                    {line.stockItemId ? " · item de estoque" : " · linha livre"}
                  </p>
                  <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[1fr_7rem_8rem_auto]">
                    <div className="col-span-2 sm:col-span-1">
                      <TextField
                        id={`line-${line.key}`}
                        label="Descrição"
                        value={line.description}
                        maxLength={200}
                        disabled={disabled}
                        onValueChange={(value) => patchLine(line.key, { description: value })}
                      />
                    </div>
                    <NumberField
                      id={`qty-${line.key}`}
                      label="Quantidade"
                      value={line.quantity}
                      disabled={disabled}
                      onValueChange={(value) => patchLine(line.key, { quantity: value })}
                    />
                    <MoneyField
                      id={`price-${line.key}`}
                      label="Preço"
                      value={line.price}
                      disabled={disabled}
                      onValueChange={(value) => patchLine(line.key, { price: value })}
                    />
                    <IconButton
                      label={`Remover a linha ${index + 1}`}
                      icon={Trash2}
                      destructive
                      disabled={disabled}
                      onClick={() =>
                        setLines((current) => current.filter((item) => item.key !== line.key))
                      }
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
          {form.errors["lines"] ? (
            <p className="text-sm text-destructive" role="alert">
              {form.errors["lines"]}
            </p>
          ) : null}
        </section>

        <FieldGroup
          legend="Frete e notas"
          hideLegend
          disabled={disabled}
          bodyClassName="grid gap-4 sm:grid-cols-2"
        >
          <MoneyField
            id="purchase-shipping"
            label="Frete "
            tip={{ label: "Sobre o frete", content: "Valor final, com IVA." }}
            error={form.errors["shippingCents"]}
            value={shipping}
            disabled={disabled}
            onValueChange={setShipping}
          />
          <div className="sm:row-span-1">
            <TextAreaField
              id="purchase-notes"
              label="Notas"
              value={notes}
              maxLength={1000}
              rows={2}
              disabled={disabled}
              onValueChange={setNotes}
            />
          </div>
        </FieldGroup>

        <p className="flex items-center gap-1.5 text-sm text-foreground">
          Total {received ? "" : "previsto "}
          <strong>{formatMoney(total)}</strong>
          <InfoTip label="Sobre o total">
            Os preços são valores finais; o valor só conta nas contas quando a fatura é registrada
            como despesa.
          </InfoTip>
        </p>

        <FormError message={form.error} />

        <div className="flex flex-wrap justify-end gap-2">
          {received ? (
            <Button type="submit" disabled={disabled} loading={form.busy}>
              <Save aria-hidden="true" />
              Registrar compra recebida
            </Button>
          ) : (
            <>
              <Button type="submit" variant="outline" disabled={disabled} loading={form.busy}>
                <Save aria-hidden="true" />
                Salvar rascunho
              </Button>
              {canOrder ? (
                <Button type="button" disabled={disabled} onClick={() => save(true)}>
                  <Send aria-hidden="true" />
                  Salvar e pedir
                </Button>
              ) : null}
            </>
          )}
        </div>
      </SectionCard>

      <Dialog open={picking} onOpenChange={setPicking}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <PackagePlus className="size-5 text-muted-foreground" aria-hidden="true" />
              Acrescentar item
            </DialogTitle>
            <DialogDescription>
              Escolha o item e, se o fornecedor já o vende, a oferta: o preço e a unidade vêm
              preenchidos.
            </DialogDescription>
          </DialogHeader>
          <StockItemPicker supplierId={supplierId || undefined} onPick={addFromItem} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPicking(false)}>
              <ArrowLeft aria-hidden="true" />
              Voltar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
