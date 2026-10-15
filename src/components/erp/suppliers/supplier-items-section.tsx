import { useRouter } from "@tanstack/react-router";
import { Boxes, CircleOff, Pencil, PackageSearch, Plus, Save, Star, Trash2, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/shared/admin/auth-shell";
import { ConfirmDialog } from "@/components/shared/admin/confirm-dialog";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { MoneyField, NumberField, TextField } from "@/components/shared/admin/form-fields";
import { IconButton } from "@/components/shared/admin/icon-button";
import { InfoTip } from "@/components/shared/admin/info-tip";
import { StockItemPicker } from "@/components/erp/purchases/stock-item-picker";
import { Badge } from "@/components/shared/ui/badge";
import { Button } from "@/components/shared/ui/button";
import { Checkbox } from "@/components/shared/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { Label } from "@/components/shared/ui/label";
import { useFormSubmit } from "@/hooks/shared/use-form-submit";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { centsToEurosInput, formatDate, formatMoney, parseEurosToCents } from "@/lib/shared/format";
import { supplierItemFormSchema } from "@/lib/erp/purchases/schemas";
import { deleteSupplierItem, saveSupplierItem } from "@/lib/erp/purchases/suppliers.functions";
import type { Supplier, SupplierItem } from "@/lib/erp/purchases/types";
import { SupplierStatus } from "@/lib/erp/purchases/types";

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
        <h2
          id="supplier-items"
          className="flex items-center gap-2 font-display text-xl text-foreground"
        >
          <Boxes className="size-5 text-argila" aria-hidden="true" />O que vende
        </h2>
        {canManage ? (
          <Button type="button" variant="outline" size="sm" onClick={() => setEditing("new")}>
            <Plus aria-hidden="true" />
            Acrescentar artigo
          </Button>
        ) : null}
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={PackageSearch}
          title="Nenhum artigo ainda"
          description="Acrescente o que compra a este fornecedor, com o preço e a unidade em que ele vende (por exemplo, «resma de 500 folhas»)."
          action={
            canManage ? (
              <Button type="button" onClick={() => setEditing("new")}>
                <Plus aria-hidden="true" />
                Acrescentar artigo
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul className="divide-y divide-border">
          {items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="font-medium text-foreground">
                  {item.name}
                  {item.preferred ? (
                    <Badge
                      variant="outline"
                      className="ml-2 gap-1.5 border-argila/40 bg-argila/10 font-normal text-argila"
                    >
                      <Star className="size-3" aria-hidden="true" />
                      Preferido
                    </Badge>
                  ) : null}
                  {item.status === SupplierStatus.Inactive ? (
                    <Badge
                      variant="outline"
                      className="ml-2 gap-1.5 border-border bg-muted font-normal text-muted-foreground"
                    >
                      <CircleOff className="size-3" aria-hidden="true" />
                      Inativo
                    </Badge>
                  ) : null}
                </p>
                <p className="text-sm text-muted-foreground">
                  {item.stockItemName ? `${item.stockItemName} · ` : "Sem item de estoque · "}
                  {item.priceCents === null ? "sem preço" : formatMoney(item.priceCents)} por{" "}
                  {item.unitLabel}
                  {item.unitFactor !== 1 ? ` (${item.unitFactor} no estoque)` : ""}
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
                    label="Excluir artigo"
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
        title="Excluir artigo?"
        description={
          <p>
            «{removing?.name}» deixa de estar associado a este fornecedor. As compras já feitas
            mantêm-se.
          </p>
        }
        confirmLabel="Excluir artigo"
        onConfirm={async () => {
          if (!removing) return false;
          const result = await deleteSupplierItem({ data: { id: removing.id } });
          if (!result.ok) {
            toast.error(result.message);
            return false;
          }
          toast.success("Artigo excluído.");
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
        toast.success("Artigo salvo.");
        await onSaved();
      },
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !form.busy && onClose()}>
      <DialogContent
        aria-describedby={undefined}
        className="max-h-[90vh] overflow-y-auto sm:max-w-xl"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Boxes className="size-5 text-argila" aria-hidden="true" />
            {item ? "Editar artigo" : "Novo artigo"}
            <InfoTip label="Sobre o artigo">
              Como este fornecedor vende o item, e a que preço. A compra converte para a unidade do
              estoque.
            </InfoTip>
          </DialogTitle>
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
              <Label className="flex items-center gap-1.5">
                Item de estoque
                <InfoTip label="Sobre o item de estoque">
                  Opcional. Sem item (um serviço, ou algo que não se conta), a compra não mexe no
                  estoque.
                </InfoTip>
              </Label>
              {picking ? (
                <div className="space-y-2 rounded-xl border border-border p-3">
                  <div className="flex justify-end">
                    <IconButton label="Fechar a busca" icon={X} onClick={() => setPicking(false)} />
                  </div>
                  <StockItemPicker
                    supplierId={supplierId}
                    onPick={(picked) => {
                      setStockItem({ id: picked.id, name: picked.name });
                      if (!name) setName(picked.name);
                      setPicking(false);
                    }}
                  />
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2">
                  <span className="flex min-w-0 items-center gap-2 text-sm">
                    <PackageSearch
                      className="size-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span
                      className={
                        stockItem ? "truncate text-foreground" : "truncate text-muted-foreground"
                      }
                    >
                      {stockItem ? stockItem.name : "Nenhum item"}
                    </span>
                  </span>
                  <span className="flex shrink-0 gap-1">
                    <IconButton
                      label={stockItem ? "Mudar item" : "Escolher item"}
                      icon={stockItem ? Pencil : Plus}
                      variant="outline"
                      onClick={() => setPicking(true)}
                    />
                    {stockItem ? (
                      <IconButton
                        label="Remover item"
                        icon={X}
                        destructive
                        onClick={() => {
                          setStockItem(null);
                          setPreferred(false);
                        }}
                      />
                    ) : null}
                  </span>
                </div>
              )}
            </div>

            <TextField
              id="si-name"
              label="Nome neste fornecedor"
              required
              error={form.errors["name"]}
              value={name}
              maxLength={160}
              onValueChange={setName}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                id="si-code"
                label="Código do fornecedor"
                value={code}
                onValueChange={setCode}
              />
              <TextField
                id="si-url"
                label="Link"
                placeholder="https://"
                tip={{ label: "Sobre o link", content: "Opcional. A página do produto." }}
                value={url}
                onValueChange={(value) => setUrl(value.replace(/\s/g, ""))}
              />
              <TextField
                id="si-unit"
                label="Unidade de compra"
                placeholder="resma"
                tip={{
                  label: "Sobre a unidade de compra",
                  content: "Como o fornecedor vende: resma, caixa, rolo.",
                }}
                error={form.errors["unitLabel"]}
                value={unitLabel}
                onValueChange={setUnitLabel}
              />
              <NumberField
                id="si-factor"
                label="Unidades de estoque em cada"
                tip={{
                  label: "Sobre as unidades de estoque",
                  content:
                    "Quantas unidades do estoque vêm em cada unidade de compra. Uma resma de 500 folhas → 500.",
                }}
                error={form.errors["unitFactor"]}
                value={factor}
                onValueChange={setFactor}
              />
              <MoneyField
                id="si-price"
                label="Preço por unidade de compra "
                tip={{
                  label: "Sobre o preço",
                  content: "Valor final, com IVA.",
                }}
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

            <div className="flex flex-wrap gap-x-6 gap-y-2 border-t border-border pt-4">
              <label className="flex items-center gap-2 text-sm text-foreground">
                <Checkbox
                  checked={preferred}
                  disabled={!stockItem}
                  onCheckedChange={(checked) => setPreferred(checked === true)}
                />
                <Star className="size-4 text-argila" aria-hidden="true" />
                Fornecedor preferido
                <InfoTip label="Sobre o fornecedor preferido">
                  Só para artigos ligados a um item de estoque. É o primeiro a ser sugerido nas
                  compras.
                </InfoTip>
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
            <X aria-hidden="true" />
            Cancelar
          </Button>
          <Button type="submit" form="supplier-item-form" disabled={form.busy}>
            <Save aria-hidden="true" />
            {form.busy ? "Salvando…" : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
