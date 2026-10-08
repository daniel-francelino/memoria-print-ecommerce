import { useRouter } from "@tanstack/react-router";
import { PackagePlus, PenLine, Save, Send, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Field, FormError } from "@/components/admin/auth-shell";
import { IconButton } from "@/components/admin/icon-button";
import { StockItemPicker } from "@/components/purchases/stock-item-picker";
import { Button } from "@/components/ui/button";
import { DatePickerField } from "@/components/ui/date-picker-field";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { Textarea } from "@/components/ui/textarea";
import { useFormSubmit } from "@/hooks/use-form-submit";
import { bypassUnsavedGuard, useUnsavedChanges } from "@/hooks/use-unsaved-changes";
import { can } from "@/lib/auth/actions";
import { useAuth } from "@/lib/auth/use-auth";
import { centsToEurosInput, formatMoney, parseEurosToCents } from "@/lib/format";
import { createReceivedPurchase, savePurchase } from "@/lib/purchases/purchases.functions";
import { createReceivedSchema, savePurchaseSchema } from "@/lib/purchases/schemas";
import {
  placedViaLabels,
  type LineDraft,
  type PlacedVia,
  type PurchasableItem,
  type PurchaseDetail,
  type SupplierItem,
  type SupplierOption,
  PurchaseState,
} from "@/lib/purchases/types";
import { todayLisbon } from "@/lib/reports/dates";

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

  const supplier = suppliers.find((item) => item.id === supplierId);
  const total =
    lines.reduce((sum, line) => {
      const qty = decimal(line.quantity);
      const price = parseEurosToCents(line.price);
      return (
        sum + (Number.isFinite(qty) && typeof price === "number" ? Math.round(qty * price) : 0)
      );
    }, 0) + (parseEurosToCents(shipping) || 0);

  const dirty = purchase
    ? true
    : lines.length > 0 ||
      notes.trim() !== "" ||
      reference.trim() !== "" ||
      supplierId !== (initialSupplierId ?? "");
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
        toast.success(order ? "Compra pedida." : "Rascunho guardado.");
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
        toast.success("Compra registada e material recebido.");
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
      <form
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
        className="space-y-6 rounded-2xl border border-border bg-card p-5"
      >
        <fieldset className="space-y-4" disabled={disabled}>
          <legend className="sr-only">Compra</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="purchase-supplier">
                Fornecedor
                <span aria-hidden="true" className="ml-1 text-destructive">
                  *
                </span>
              </Label>
              <Select value={supplierId} onValueChange={changeSupplier}>
                <SelectTrigger
                  id="purchase-supplier"
                  aria-invalid={form.errors["supplierId"] ? true : undefined}
                >
                  <SelectValue placeholder="Escolher fornecedor" />
                </SelectTrigger>
                <SelectContent>
                  {suppliers.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {form.errors["supplierId"] ? (
                <p className="text-sm text-destructive">{form.errors["supplierId"]}</p>
              ) : suppliers.length === 0 ? (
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
                hint={
                  supplier?.leadTimeDays != null
                    ? `Prazo habitual deste fornecedor: ${supplier.leadTimeDays} dias.`
                    : "Deixe vazio se ainda não souber: aparece como «Data por confirmar»."
                }
                clearable
                value={expectedOn}
                onChange={setExpectedOn}
                error={form.errors["expectedOn"]}
              />
            )}

            <div className="space-y-1.5">
              <Label htmlFor="purchase-via">Como se pede</Label>
              <Select value={via} onValueChange={setVia}>
                <SelectTrigger id="purchase-via">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_VIA}>Por indicar</SelectItem>
                  {(Object.keys(placedViaLabels) as PlacedVia[]).map((item) => (
                    <SelectItem key={item} value={item}>
                      {placedViaLabels[item]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Field
              id="purchase-ref"
              label="Referência do fornecedor"
              hint="Número do pedido, da fatura ou da encomenda online."
              value={reference}
              maxLength={120}
              onChange={(event) => setReference(event.target.value)}
            />
          </div>
        </fieldset>

        <section aria-labelledby="purchase-lines" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="purchase-lines" className="font-display text-xl text-foreground">
              O que se compra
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
                Item de stock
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
            <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
              Acrescente o que vai comprar. Uma linha livre serve para o que não se conta no stock
              (fita-cola, cartões de visita…).
            </p>
          ) : (
            <ul className="space-y-3">
              {lines.map((line, index) => (
                <li
                  key={line.key}
                  className="grid gap-3 rounded-xl border border-border bg-background p-3 sm:grid-cols-[1fr_7rem_8rem_auto]"
                >
                  <div className="space-y-1">
                    <Label htmlFor={`line-${line.key}`} className="text-xs">
                      Linha {index + 1}
                      {line.stockItemId ? " · item de stock" : " · linha livre"}
                    </Label>
                    <Input
                      id={`line-${line.key}`}
                      value={line.description}
                      maxLength={200}
                      disabled={disabled}
                      onChange={(event) => patchLine(line.key, { description: event.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`qty-${line.key}`} className="text-xs">
                      Quantidade ({line.unitLabel})
                    </Label>
                    <Input
                      id={`qty-${line.key}`}
                      inputMode="decimal"
                      value={line.quantity}
                      disabled={disabled}
                      onChange={(event) => patchLine(line.key, { quantity: event.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`price-${line.key}`} className="text-xs">
                      Preço unit. (€)
                    </Label>
                    <Input
                      id={`price-${line.key}`}
                      inputMode="decimal"
                      value={line.price}
                      disabled={disabled}
                      onChange={(event) => patchLine(line.key, { price: event.target.value })}
                    />
                  </div>
                  <div className="flex items-end">
                    <IconButton
                      label={`Retirar a linha ${index + 1}`}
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

        <fieldset className="grid gap-4 sm:grid-cols-2" disabled={disabled}>
          <legend className="sr-only">Portes e notas</legend>
          <Field
            id="purchase-shipping"
            label="Portes (€)"
            inputMode="decimal"
            hint="Montante final, com IVA."
            error={form.errors["shippingCents"]}
            value={shipping}
            onChange={(event) => setShipping(event.target.value)}
          />
          <div className="space-y-1.5 sm:row-span-1">
            <Label htmlFor="purchase-notes">Notas</Label>
            <Textarea
              id="purchase-notes"
              value={notes}
              maxLength={1000}
              rows={2}
              onChange={(event) => setNotes(event.target.value)}
            />
          </div>
        </fieldset>

        <p className="text-sm text-foreground">
          Total {received ? "" : "previsto "}
          <strong>{formatMoney(total)}</strong>. Os preços são montantes finais; o valor só conta
          nas contas quando a fatura é registada como despesa.
        </p>

        <FormError message={form.error} />

        <div className="flex flex-wrap justify-end gap-2">
          {received ? (
            <Button type="submit" disabled={disabled}>
              <Save aria-hidden="true" />
              {form.busy ? "A registar…" : "Registar compra recebida"}
            </Button>
          ) : (
            <>
              <Button type="submit" variant="outline" disabled={disabled}>
                <Save aria-hidden="true" />
                {form.busy ? "A salvar…" : "Salvar rascunho"}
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
      </form>

      <Dialog open={picking} onOpenChange={setPicking}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Acrescentar item</DialogTitle>
            <DialogDescription>
              Escolha o item e, se o fornecedor já o vende, a oferta: o preço e a unidade vêm
              preenchidos.
            </DialogDescription>
          </DialogHeader>
          <StockItemPicker supplierId={supplierId || undefined} onPick={addFromItem} />
        </DialogContent>
      </Dialog>
    </>
  );
}
