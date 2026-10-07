import { useRouter } from "@tanstack/react-router";
import { Save } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Field, FormError } from "@/components/admin/auth-shell";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useFormSubmit } from "@/hooks/use-form-submit";
import { bypassUnsavedGuard, useUnsavedChanges } from "@/hooks/use-unsaved-changes";
import { createItemSchema, updateItemSchema } from "@/lib/stock/schemas";
import { createStockItem, updateStockItem } from "@/lib/stock/stock.functions";
import {
  isWholeUnit,
  stockUnitLabels,
  type StockItem,
  type StockKind,
  type StockUnit,
} from "@/lib/stock/types";

const parseDecimal = (text: string) => {
  const cleaned = text.trim().replace(",", ".");
  return cleaned === "" ? 0 : Number(cleaned);
};

/** Creates packaging/materials; edits name, unit and minimum of any item. */
export function StockItemForm({
  item,
  readOnly = false,
  unitLocked = false,
  trackLocked = unitLocked,
  onSaved,
  onStateChange,
  id,
}: {
  item?: StockItem;
  readOnly?: boolean;
  /** The unit cannot change after the first movement. */
  unitLocked?: boolean;
  /** The counting cannot change once there are movements or reservations. */
  trackLocked?: boolean;
  /** Runs after saving (in a side panel), with the id of a new item. */
  onSaved?: (createdId?: string) => void | Promise<void>;
  onStateChange?: (state: { dirty: boolean; busy: boolean }) => void;
  /** Form id, so a button outside it (the panel footer) can submit it. */
  id?: string;
}) {
  const router = useRouter();
  const form = useFormSubmit();
  const [name, setName] = useState(item?.name ?? "");
  const [kind, setKind] = useState<Exclude<StockKind, "finished_product">>("material");
  const [unit, setUnit] = useState<StockUnit>(item?.unit ?? "unit");
  const [min, setMin] = useState(item ? String(item.minQuantity).replace(".", ",") : "0");
  const [track, setTrack] = useState(item?.tracked ?? true);

  const dirty = item
    ? name.trim() !== item.name ||
      unit !== item.unit ||
      parseDecimal(min) !== item.minQuantity ||
      track !== item.tracked
    : name.trim() !== "";
  useUnsavedChanges(dirty);
  useEffect(() => {
    onStateChange?.({ dirty, busy: form.busy });
  }, [dirty, form.busy, onStateChange]);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const minQuantity = parseDecimal(min);

    if (item) {
      void form.submit(
        updateItemSchema,
        {
          id: item.id,
          name,
          unit,
          minQuantity: Number.isFinite(minQuantity) ? minQuantity : Number.NaN,
          trackQuantity: track,
        },
        (data) => updateStockItem({ data }),
        async () => {
          toast.success("Item guardado.");
          if (onSaved) {
            await onSaved();
            return;
          }
          await router.invalidate();
        },
      );
      return;
    }

    void form.submit(
      createItemSchema,
      {
        name,
        kind,
        unit,
        minQuantity: Number.isFinite(minQuantity) ? minQuantity : Number.NaN,
        trackQuantity: track,
      },
      (data) => createStockItem({ data }),
      async (result) => {
        toast.success("Item criado. Registe agora a primeira entrada.");
        if (onSaved) {
          await onSaved(result.id);
          return;
        }
        bypassUnsavedGuard();
        await router.navigate({
          to: "/admin/stock/$stockItemId",
          params: { stockItemId: result.id },
        });
      },
    );
  }

  const disabled = readOnly || form.busy;

  return (
    <form
      id={id}
      ref={form.formRef}
      onSubmit={onSubmit}
      noValidate
      className={id ? "space-y-4" : "space-y-4 rounded-2xl border border-border bg-card p-5"}
    >
      <Field
        id="stock-name"
        label="Nome"
        required
        hint={
          item?.kind === "finished_product"
            ? "O nome vem do produto e da variação."
            : "Por exemplo: Papel A4 (folhas) ou Envelope pequeno."
        }
        error={form.errors["name"]}
        value={name}
        disabled={disabled}
        maxLength={160}
        onChange={(event) => setName(event.target.value)}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        {item ? null : (
          <div className="space-y-1.5">
            <Label htmlFor="stock-kind">Tipo</Label>
            <Select
              value={kind}
              onValueChange={(value) => setKind(value as typeof kind)}
              disabled={disabled}
            >
              <SelectTrigger id="stock-kind">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="material">Material</SelectItem>
                <SelectItem value="packaging">Embalagem</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Produtos acabados nascem das variações fornecidas por stock.
            </p>
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="stock-unit">Unidade</Label>
          <Select
            value={unit}
            onValueChange={(value) => setUnit(value as StockUnit)}
            disabled={disabled || unitLocked}
          >
            <SelectTrigger id="stock-unit">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(stockUnitLabels) as StockUnit[]).map((key) => (
                <SelectItem key={key} value={key}>
                  {stockUnitLabels[key]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            {unitLocked
              ? "Já não pode mudar: há movimentos registados."
              : isWholeUnit(unit)
                ? "Quantidades inteiras."
                : "Aceita até 3 casas decimais."}
          </p>
        </div>

        {track ? (
          <Field
            id="stock-min"
            label="Quantidade mínima"
            inputMode="decimal"
            hint="Abaixo ou igual a este valor aparece o aviso de stock baixo."
            error={form.errors["minQuantity"]}
            value={min}
            disabled={disabled}
            onChange={(event) => setMin(event.target.value)}
          />
        ) : null}
      </div>

      {item?.kind === "finished_product" ? null : (
        <div className="flex items-start gap-3 rounded-xl border border-border bg-muted/40 p-3">
          <Switch
            id="stock-track"
            checked={track}
            onCheckedChange={setTrack}
            disabled={disabled || trackLocked}
            aria-describedby="stock-track-hint"
          />
          <div className="space-y-0.5">
            <Label htmlFor="stock-track">Contar quantidades</Label>
            <p id="stock-track-hint" className="text-xs text-muted-foreground">
              {trackLocked
                ? "Já não pode mudar: há movimentos ou reservas registados."
                : track
                  ? "Há saldo, movimentos e aviso de stock baixo."
                  : "Sem saldo nem avisos: só se marca quando é preciso comprar (cartões de visita, fita-cola…)."}
            </p>
          </div>
        </div>
      )}

      <FormError message={form.error} />

      {readOnly || id ? null : (
        <div className="flex justify-end">
          <Button type="submit" disabled={form.busy || (!!item && !dirty)}>
            <Save aria-hidden="true" />
            {form.busy ? "A salvar…" : "Salvar"}
          </Button>
        </div>
      )}
    </form>
  );
}
