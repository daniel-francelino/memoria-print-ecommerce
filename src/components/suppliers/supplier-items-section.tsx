import { useRouter } from "@tanstack/react-router";
import { Pencil, Plus, Star, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Field, FormError } from "@/components/admin/auth-shell";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { MoneyField, NumberField } from "@/components/admin/form-fields";
import { IconButton } from "@/components/admin/icon-button";
import { StockItemPicker } from "@/components/purchases/stock-item-picker";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { useFormSubmit } from "@/hooks/use-form-submit";
import { can } from "@/lib/auth/actions";
import { useAuth } from "@/lib/auth/use-auth";
import { centsToEurosInput, formatDate, formatMoney, parseEurosToCents } from "@/lib/format";
import { supplierItemFormSchema } from "@/lib/purchases/schemas";
import { deleteSupplierItem, saveSupplierItem } from "@/lib/purchases/suppliers.functions";
import type { Supplier, SupplierItem } from "@/lib/purchases/types";
import { SupplierStatus } from "@/lib/purchases/types";

/** What this supplier sells: the items, their code, the unit they are bought in and the price. */
export function SupplierItemsSection({
  supplier,
  items,
}: {
  supplier: Supplier;
  items: SupplierItem[];
}) {
  const auth = useAuth();
  const router = useRouter();
  const canManage = can(auth, "supply.manage");
  const [editing, setEditing] = useState<SupplierItem | "new" | null>(null);
  const [removing, setRemoving] = useState<SupplierItem | null>(null);

  return (
    <section
      aria-labelledby="supplier-items"
      className="space-y-3 rounded-2xl border border-border bg-card p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="supplier-items" className="font-display text-xl text-foreground">
          O que vende
        </h2>
        {canManage ? (
          <Button type="button" variant="outline" size="sm" onClick={() => setEditing("new")}>
            <Plus aria-hidden="true" />
            Acrescentar artigo
          </Button>
        ) : null}
      </div>

      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Ainda não há artigos. Acrescente o que compra a este fornecedor, com o preço e a unidade
          em que vende (por exemplo, «resma de 500 folhas»).
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="font-medium text-foreground">
                  {item.name}
                  {item.preferred ? (
                    <span className="ml-2 inline-flex items-center gap-1 text-xs font-normal text-argila">
                      <Star className="size-3" aria-hidden="true" /> Preferido
                    </span>
                  ) : null}
                  {item.status === SupplierStatus.Inactive ? (
                    <span className="ml-2 text-xs font-normal text-muted-foreground">Inativo</span>
                  ) : null}
                </p>
                <p className="text-sm text-muted-foreground">
                  {item.stockItemName ? `${item.stockItemName} · ` : "Sem item de stock · "}
                  {item.priceCents === null ? "sem preço" : formatMoney(item.priceCents)} por{" "}
                  {item.unitLabel}
                  {item.unitFactor !== 1 ? ` (${item.unitFactor} no stock)` : ""}
                  {item.code ? ` · cód. ${item.code}` : ""}
                </p>
                {item.lastPriceCents !== null ? (
                  <p className="text-xs text-muted-foreground">
                    Último preço pago: {formatMoney(item.lastPriceCents)}
                    {item.lastPaidOn ? ` em ${formatDate(item.lastPaidOn)}` : ""}
                  </p>
                ) : null}
              </div>
              {canManage ? (
                <div className="flex gap-1">
                  <IconButton
                    label="Editar artigo"
                    icon={Pencil}
                    onClick={() => setEditing(item)}
                  />
                  <IconButton
                    label="Eliminar artigo"
                    icon={Trash2}
                    destructive
                    onClick={() => setRemoving(item)}
                  />
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {editing ? (
        <ItemDialog
          supplierId={supplier.id}
          item={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await router.invalidate();
          }}
        />
      ) : null}

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        destructive
        title="Eliminar artigo?"
        description={
          <p>
            «{removing?.name}» deixa de estar associado a este fornecedor. As compras já feitas
            mantêm-se.
          </p>
        }
        confirmLabel="Eliminar artigo"
        onConfirm={async () => {
          if (!removing) return false;
          const result = await deleteSupplierItem({ data: { id: removing.id } });
          if (!result.ok) {
            toast.error(result.message);
            return false;
          }
          toast.success("Artigo eliminado.");
          setRemoving(null);
          await router.invalidate();
          return true;
        }}
      />
    </section>
  );
}

function ItemDialog({
  supplierId,
  item,
  onClose,
  onSaved,
}: {
  supplierId: string;
  item: SupplierItem | null;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const form = useFormSubmit();
  const [stockItem, setStockItem] = useState<{ id: string; name: string } | null>(
    item?.stockItemId ? { id: item.stockItemId, name: item.stockItemName ?? "" } : null,
  );
  const [picking, setPicking] = useState(false);
  const [name, setName] = useState(item?.name ?? "");
  const [code, setCode] = useState(item?.code ?? "");
  const [url, setUrl] = useState(item?.url ?? "");
  const [unitLabel, setUnitLabel] = useState(item?.unitLabel ?? "unidade");
  const [factor, setFactor] = useState(item ? String(item.unitFactor).replace(".", ",") : "1");
  const [price, setPrice] = useState(centsToEurosInput(item?.priceCents));
  const [minQty, setMinQty] = useState(item?.minOrderQty?.toString() ?? "");
  const [lead, setLead] = useState(item?.leadTimeDays?.toString() ?? "");
  const [preferred, setPreferred] = useState(item?.preferred ?? false);
  const [active, setActive] = useState((item?.status ?? "active") === SupplierStatus.Active);

  const decimal = (text: string) => Number(text.trim().replace(",", "."));

  function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    void form.submit(
      supplierItemFormSchema,
      {
        name,
        stockItemId: stockItem?.id ?? null,
        code,
        url,
        unitLabel,
        unitFactor: decimal(factor),
        priceCents: price.trim() === "" ? undefined : (parseEurosToCents(price) ?? Number.NaN),
        minOrderQty: minQty.trim() === "" ? undefined : decimal(minQty),
        leadTimeDays: lead.trim() === "" ? undefined : Number(lead),
        preferred,
        status: active ? "active" : "inactive",
      },
      (data) =>
        saveSupplierItem({ data: { ...data, supplierId, ...(item ? { id: item.id } : {}) } }),
      async () => {
        toast.success("Artigo guardado.");
        await onSaved();
      },
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !form.busy && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{item ? "Editar artigo" : "Novo artigo"}</DialogTitle>
          <DialogDescription>
            Como este fornecedor vende o item, e a que preço. A compra converte para a unidade do
            stock.
          </DialogDescription>
        </DialogHeader>

        <form
          id="supplier-item-form"
          ref={form.formRef}
          onSubmit={onSubmit}
          noValidate
          className="space-y-4"
        >
          <fieldset disabled={form.busy} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Item de stock</Label>
              {picking ? (
                <StockItemPicker
                  supplierId={supplierId}
                  onPick={(picked) => {
                    setStockItem({ id: picked.id, name: picked.name });
                    if (!name) setName(picked.name);
                    setPicking(false);
                  }}
                />
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm text-foreground">
                    {stockItem ? stockItem.name : "Nenhum (serviço ou algo que não se conta)"}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setPicking(true)}
                  >
                    {stockItem ? "Mudar" : "Escolher item"}
                  </Button>
                  {stockItem ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setStockItem(null);
                        setPreferred(false);
                      }}
                    >
                      Retirar
                    </Button>
                  ) : null}
                </div>
              )}
            </div>

            <Field
              id="si-name"
              label="Nome neste fornecedor"
              required
              error={form.errors["name"]}
              value={name}
              maxLength={160}
              onChange={(event) => setName(event.target.value)}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                id="si-code"
                label="Código do fornecedor"
                value={code}
                onChange={(event) => setCode(event.target.value)}
              />
              <Field
                id="si-url"
                label="Ligação"
                hint="Página do produto, opcional."
                value={url}
                onChange={(event) => setUrl(event.target.value)}
              />
              <Field
                id="si-unit"
                label="Unidade de compra"
                hint="Por exemplo: resma, caixa, rolo."
                error={form.errors["unitLabel"]}
                value={unitLabel}
                onChange={(event) => setUnitLabel(event.target.value)}
              />
              <NumberField
                id="si-factor"
                label="Unidades de stock em cada"
                hint="Uma resma de 500 folhas → 500."
                error={form.errors["unitFactor"]}
                value={factor}
                onValueChange={setFactor}
              />
              <MoneyField
                id="si-price"
                label="Preço por unidade de compra (€)"
                hint="Montante final, com IVA."
                error={form.errors["priceCents"]}
                value={price}
                onValueChange={setPrice}
              />
              <NumberField
                id="si-min"
                label="Encomenda mínima"
                error={form.errors["minOrderQty"]}
                value={minQty}
                onValueChange={setMinQty}
              />
              <NumberField
                id="si-lead"
                label="Prazo (dias)"
                error={form.errors["leadTimeDays"]}
                value={lead}
                onValueChange={setLead}
              />
            </div>

            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm text-foreground">
                <Checkbox
                  checked={preferred}
                  disabled={!stockItem}
                  onCheckedChange={(checked) => setPreferred(checked === true)}
                />
                Fornecedor preferido para este item
              </label>
              <label className="flex items-center gap-2 text-sm text-foreground">
                <Checkbox
                  checked={active}
                  onCheckedChange={(checked) => setActive(checked === true)}
                />
                Ativo
              </label>
            </div>
            <FormError message={form.error} />
          </fieldset>
        </form>

        <DialogFooter>
          <Button type="button" variant="outline" disabled={form.busy} onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" form="supplier-item-form" disabled={form.busy}>
            {form.busy ? "A salvar…" : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
