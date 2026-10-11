import { useRouter } from "@tanstack/react-router";
import { Save } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/admin/auth-shell";
import { SelectField, TextField } from "@/components/admin/form-fields";
import { InfoTip } from "@/components/admin/info-tip";
import { ZoomableThumb } from "@/components/media/zoomable-thumb";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useFormSubmit } from "@/hooks/use-form-submit";
import { bypassUnsavedGuard, useUnsavedChanges } from "@/hooks/use-unsaved-changes";
import { maskQuantity } from "@/lib/format";
import { createItemSchema, updateItemSchema } from "@/lib/stock/schemas";
import { createStockItem, updateStockItem } from "@/lib/stock/stock.functions";
import {
  StockKind,
  StockUnit,
  isWholeUnit,
  stockKindLabels,
  stockUnitLabels,
  type StockItem,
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
  image,
  onSaved,
  onStateChange,
  id,
  bare = false,
}: {
  item?: StockItem;
  readOnly?: boolean;
  /** The unit cannot change after the first movement. */
  unitLocked?: boolean;
  /** The counting cannot change once there are movements or reservations. */
  trackLocked?: boolean;
  /** Image of the variation behind a finished product: shown, never editable here. */
  image?: { url: string | null };
  /** Runs after saving (in a side panel), with the id of a new item. */
  onSaved?: (createdId?: string) => void | Promise<void>;
  onStateChange?: (state: { dirty: boolean; busy: boolean }) => void;
  /** Form id, so a button outside it (the panel footer) can submit it. */
  id?: string;
  /** Without its own card, to sit inside a card that holds more than this form. */
  bare?: boolean;
}) {
  const router = useRouter();
  const form = useFormSubmit();
  const [name, setName] = useState(item?.name ?? "");
  const [kind, setKind] = useState<Exclude<StockKind, typeof StockKind.FinishedProduct>>(
    StockKind.Material,
  );
  const [unit, setUnit] = useState<StockUnit>(item?.unit ?? StockUnit.Unit);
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
          toast.success("Item salvo.");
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
        toast.success("Item criado. Registre agora a primeira entrada.");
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

  const fields = (
    <>
      <TextField
        id="stock-name"
        label="Nome"
        required
        tip={{
          label: "Sobre o nome",
          content:
            item?.kind === StockKind.FinishedProduct
              ? "O nome vem do produto e da variação."
              : "Por exemplo: Papel A4 (folhas) ou Envelope pequeno.",
        }}
        counter
        maxLength={160}
        error={form.errors["name"]}
        value={name}
        disabled={disabled}
        onValueChange={setName}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        {item ? null : (
          <SelectField
            id="stock-kind"
            label="Tipo"
            tip={{
              label: "Sobre o tipo",
              content: "Produtos acabados nascem das variações fornecidas por estoque.",
            }}
            value={kind}
            onValueChange={(value) => setKind(value as typeof kind)}
            options={[
              { value: StockKind.Material, label: stockKindLabels[StockKind.Material] },
              { value: StockKind.Packaging, label: stockKindLabels[StockKind.Packaging] },
            ]}
            disabled={disabled}
          />
        )}

        <SelectField
          id="stock-unit"
          label="Unidade"
          tip={{
            label: "Sobre a unidade",
            content: unitLocked
              ? "Não pode mais mudar: há movimentos registrados."
              : isWholeUnit(unit)
                ? "Quantidades inteiras."
                : "Aceita até 3 casas decimais.",
          }}
          value={unit}
          onValueChange={(value) => setUnit(value as StockUnit)}
          options={(Object.keys(stockUnitLabels) as StockUnit[]).map((key) => ({
            value: key,
            label: stockUnitLabels[key],
          }))}
          disabled={disabled || unitLocked}
        />

        {track ? (
          <TextField
            id="stock-min"
            label="Quantidade mínima"
            tip={{
              label: "Sobre a quantidade mínima",
              content: "Abaixo ou igual a este valor aparece o aviso de estoque baixo.",
            }}
            inputMode="decimal"
            error={form.errors["minQuantity"]}
            value={min}
            disabled={disabled}
            onValueChange={(typed) => setMin(maskQuantity(typed, isWholeUnit(unit) ? 0 : 3))}
          />
        ) : null}
      </div>

      {item?.kind === StockKind.FinishedProduct ? null : (
        <div className="flex items-start gap-3 rounded-xl border border-border bg-muted/40 p-3">
          <Switch
            id="stock-track"
            checked={track}
            onCheckedChange={setTrack}
            disabled={disabled || trackLocked}
          />
          <div className="flex items-center gap-1.5">
            <Label htmlFor="stock-track">Contar quantidades</Label>
            <InfoTip label="Sobre a contagem de quantidades">
              {trackLocked
                ? "Não pode mais mudar: há movimentos ou reservas registrados."
                : track
                  ? "Há saldo, movimentos e aviso de estoque baixo."
                  : "Sem saldo nem avisos: só se marca quando é preciso comprar (cartões de visita, fita adesiva…)."}
            </InfoTip>
          </div>
        </div>
      )}
    </>
  );

  return (
    <form
      id={id}
      ref={form.formRef}
      onSubmit={onSubmit}
      noValidate
      className={
        id || bare ? "space-y-4" : "space-y-4 rounded-2xl border border-border bg-card p-5"
      }
    >
      {image ? (
        <div className="grid gap-4 md:grid-cols-12">
          <div className="md:col-span-4">
            <ZoomableThumb
              url={image.url}
              title={item?.name ?? "item"}
              buttonClassName="w-full"
              className="aspect-square w-full rounded-lg border border-border"
            />
          </div>
          <div className="space-y-4 md:col-span-8">{fields}</div>
        </div>
      ) : (
        fields
      )}

      <FormError message={form.error} />

      {readOnly || id ? null : (
        <div className="flex justify-end">
          <Button type="submit" disabled={form.busy || (!!item && !dirty)}>
            <Save aria-hidden="true" />
            {form.busy ? "Salvando…" : "Salvar"}
          </Button>
        </div>
      )}
    </form>
  );
}
