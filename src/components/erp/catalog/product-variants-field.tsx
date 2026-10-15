import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Check, CircleCheck, CircleOff, Layers, Plus, Trash2, Undo2, X } from "lucide-react";
import { useState } from "react";

import { ActiveStatusBadge } from "@/components/erp/catalog/active-status-badge";
import { Field } from "@/components/shared/admin/auth-shell";
import { FieldGroup } from "@/components/shared/admin/field-group";
import { TextField } from "@/components/shared/admin/form-fields";
import { IconButton } from "@/components/shared/admin/icon-button";
import { Badge } from "@/components/shared/ui/badge";
import { Button } from "@/components/shared/ui/button";
import { Skeleton } from "@/components/shared/ui/skeleton";
import { Label } from "@/components/shared/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shared/ui/select";
import type {
  NewVariantDraft,
  ProductVariantsDraft,
} from "@/hooks/erp/catalog/use-product-variants";
import { suggestSku } from "@/lib/erp/catalog/sku";
import { saveVariantSchema } from "@/lib/erp/catalog/schemas";
import {
  activeStatusLabels,
  supplyLabels,
  Supply,
  type Variant,
  ActiveStatus,
} from "@/lib/erp/catalog/types";
import { getVariantAttributes } from "@/lib/erp/catalog/variants.functions";
import { centsToEurosInput, formatMoney, maskMoney, parseEurosToCents } from "@/lib/shared/format";
import { zodFieldErrors } from "@/lib/shared/forms";

const NONE = "none";

export type VariantsPermissions = {
  canCreate: boolean;
  /** Inactivate, reactivate and remove. */
  canManage: boolean;
  canEditPrice: boolean;
  canSeeCost: boolean;
  canEditCost: boolean;
};

/** Variations of a product: additions, status changes and removals stay in the draft until saved. */
export function ProductVariantsField({
  productId,
  variants,
  draft,
  permissions,
  addAllowed,
  disabled,
}: {
  productId: string;
  variants: Variant[];
  draft: ProductVariantsDraft;
  permissions: VariantsPermissions;
  /** False when the product is archived. */
  addAllowed: boolean;
  disabled?: boolean | undefined;
}) {
  const [adding, setAdding] = useState(false);
  const canAdd = permissions.canCreate && addAllowed;
  const empty = variants.length === 0 && draft.added.length === 0;

  return (
    <section aria-labelledby="product-variants" className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            id="product-variants"
            className="flex items-center gap-2 heading-card text-foreground"
          >
            <Layers className="size-5 text-muted-foreground" aria-hidden="true" />
            Variações
          </h2>
          <p className="text-sm text-muted-foreground">
            O que se vende em concreto: cada combinação de opções, com SKU e preço.
          </p>
        </div>
        {canAdd ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled || adding}
            onClick={() => setAdding(true)}
          >
            <Plus aria-hidden="true" />
            Nova variação
          </Button>
        ) : null}
      </div>

      {adding ? (
        <div className="rounded-lg border border-border bg-background p-3">
          <VariantDraftEditor
            productId={productId}
            permissions={permissions}
            onSubmit={(values) => {
              draft.add(values);
              setAdding(false);
            }}
            onCancel={() => setAdding(false)}
          />
        </div>
      ) : null}

      {empty && !adding ? (
        <p className="rounded-lg border border-dashed border-border px-4 py-5 text-sm text-muted-foreground">
          Este produto ainda não tem variações. Sem uma variação ativa não pode ser ativado.
        </p>
      ) : (
        <ul className="space-y-2">
          {variants.map((variant) => {
            const removed = draft.isRemoved(variant.id);
            const status = draft.statusOf(variant);
            const inactive = status === ActiveStatus.Inactive;
            return (
              <li
                key={variant.id}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm ${
                  removed ? "opacity-60" : ""
                }`}
              >
                <Link
                  to="/admin/variants/$variantId"
                  params={{ variantId: variant.id }}
                  className={`min-w-0 hover:underline ${removed ? "line-through" : ""}`}
                >
                  <span className="font-medium text-foreground">{variant.label}</span>
                  <span className="ml-2 text-muted-foreground">{variant.sku}</span>
                </Link>
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-foreground">{formatMoney(variant.priceCents)}</span>
                  <span className="text-muted-foreground">{supplyLabels[variant.supply]}</span>
                  <ActiveStatusBadge status={status} label={activeStatusLabels[status]} />
                  {permissions.canManage ? (
                    <span className="flex gap-1">
                      {removed ? (
                        <IconButton
                          label="Anular remoção"
                          icon={Undo2}
                          disabled={disabled}
                          onClick={() => draft.restore(variant.id)}
                        />
                      ) : (
                        <>
                          <IconButton
                            label={inactive ? "Reativar variação" : "Inativar variação"}
                            icon={inactive ? CircleCheck : CircleOff}
                            disabled={disabled}
                            onClick={() => draft.toggleStatus(variant)}
                          />
                          <IconButton
                            label="Remover variação"
                            icon={Trash2}
                            destructive
                            disabled={disabled}
                            onClick={() => draft.remove(variant.id)}
                          />
                        </>
                      )}
                    </span>
                  ) : null}
                </span>
              </li>
            );
          })}
          {draft.added.map((item) => (
            <li
              key={item.key}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-argila bg-background px-3 py-2 text-sm"
            >
              <span className="min-w-0">
                <span className="font-medium text-foreground">{item.label}</span>
                <span className="ml-2 text-muted-foreground">{item.sku}</span>
              </span>
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-foreground">{formatMoney(item.priceCents)}</span>
                <span className="text-muted-foreground">{supplyLabels[item.supply]}</span>
                <Badge variant="outline">Nova</Badge>
                <IconButton
                  label="Descartar variação nova"
                  icon={X}
                  disabled={disabled}
                  onClick={() => draft.discardNew(item.key)}
                />
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function VariantDraftEditor({
  productId,
  permissions,
  onSubmit,
  onCancel,
}: {
  productId: string;
  permissions: VariantsPermissions;
  onSubmit: (values: Omit<NewVariantDraft, "key">) => void;
  onCancel: () => void;
}) {
  const { data, isPending } = useQuery({
    queryKey: ["variant-attributes", productId],
    queryFn: () => getVariantAttributes({ data: { id: productId } }),
  });
  const attributes = data?.ok ? data.attributes : [];
  const productName = data?.ok ? data.product.name : "";
  const artCode = data?.ok ? data.product.artCode : "";

  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [sku, setSku] = useState("");
  const [price, setPrice] = useState(centsToEurosInput(0));
  const [cost, setCost] = useState("");
  const [supply, setSupply] = useState<Supply>("stock");
  const [lead, setLead] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const chosenOptions = (ids: string[]) =>
    attributes.flatMap((attribute) => {
      const option = attribute.options.find((item) => ids.includes(item.id));
      return option ? [option] : [];
    });

  function apply() {
    const optionIds = Object.values(chosen);
    const priceCents = parseEurosToCents(price);
    const costCents = parseEurosToCents(cost);
    const leadDays = lead.trim() === "" ? null : Number(lead);

    const values = {
      id: null,
      productId,
      sku,
      optionIds,
      priceCents: priceCents ?? Number.NaN,
      supply,
      leadTimeDays: leadDays === null ? null : Number.isFinite(leadDays) ? leadDays : Number.NaN,
      status: "active" as const,
      ...(permissions.canEditCost
        ? { costCents: costCents === undefined ? Number.NaN : costCents }
        : {}),
      version: null,
    };

    const parsed = saveVariantSchema.safeParse(values);
    const found: Record<string, string> = parsed.success ? {} : zodFieldErrors(parsed.error);
    const missing = attributes.find((attribute) => attribute.required && !chosen[attribute.id]);
    if (missing) found["options"] = `Escolha uma opção para «${missing.name}».`;
    if (!parsed.success || missing) {
      setErrors(found);
      return;
    }

    const names = chosenOptions(optionIds).map((option) => option.name);
    onSubmit({
      label: names.length > 0 ? names.join(" / ") : "Padrão",
      sku: parsed.data.sku,
      optionIds,
      priceCents: parsed.data.priceCents,
      costCents: parsed.data.costCents,
      supply,
      leadTimeDays: parsed.data.leadTimeDays,
    });
  }

  return (
    <div
      className="space-y-3"
      onKeyDown={(event) => {
        if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
          event.preventDefault();
          apply();
        }
      }}
    >
      {isPending ? (
        <div
          className="space-y-2 rounded-lg border border-border p-3"
          role="status"
          aria-busy="true"
          aria-label="Carregando as opções"
        >
          <Skeleton className="h-4 w-16" />
          <div className="grid gap-3 sm:grid-cols-2">
            <Skeleton className="h-16 w-full rounded-md" />
            <Skeleton className="h-16 w-full rounded-md" />
          </div>
        </div>
      ) : data && !data.ok ? (
        <p role="alert" className="text-sm text-destructive">
          {data.message}
        </p>
      ) : attributes.length > 0 ? (
        <FieldGroup legend="Opções" variant="boxed" gap="sm">
          <div className="grid gap-3 sm:grid-cols-2">
            {attributes.map((attribute) => (
              <div key={attribute.id} className="space-y-1.5">
                <Label htmlFor={`draft-variant-attr-${attribute.id}`}>
                  {attribute.name}
                  {attribute.required ? (
                    <span aria-hidden className="ml-0.5 text-destructive">
                      *
                    </span>
                  ) : null}
                </Label>
                <Select
                  value={chosen[attribute.id] ?? NONE}
                  onValueChange={(value) =>
                    setChosen((previous) => {
                      const next = { ...previous };
                      if (value === NONE) delete next[attribute.id];
                      else next[attribute.id] = value;
                      return next;
                    })
                  }
                >
                  <SelectTrigger id={`draft-variant-attr-${attribute.id}`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>Nenhuma</SelectItem>
                    {attribute.options
                      .filter((option) => option.status === ActiveStatus.Active)
                      .map((option) => (
                        <SelectItem key={option.id} value={option.id}>
                          {option.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            ))}
          </div>
          {errors["options"] ? (
            <p className="text-xs text-destructive">{errors["options"]}</p>
          ) : null}
        </FieldGroup>
      ) : null}

      <div className="flex items-end gap-2">
        <div className="flex-1">
          <TextField
            id="draft-variant-sku"
            label="SKU"
            required
            tip={{
              label: "Sobre o SKU",
              content: (
                <>
                  Letras, números, ponto, hífen ou sublinhado. Único em toda a loja.
                  <br />
                  Sugestão: MP-arte-tamanho-papel-gramatura (ex.: A4, OFFSET, 170).
                </>
              ),
            }}
            counter
            error={errors["sku"]}
            value={sku}
            maxLength={40}
            onValueChange={setSku}
          />
        </div>
        <Button
          type="button"
          variant="outline"
          className="mb-6 h-11 md:h-10"
          disabled={isPending}
          onClick={() =>
            setSku(
              suggestSku(
                artCode,
                attributes.flatMap((attribute) => {
                  const option = attribute.options.find((item) => item.id === chosen[attribute.id]);
                  return option
                    ? [{ attributeName: attribute.name, code: option.shortCode ?? option.name }]
                    : [];
                }),
                productName,
              ),
            )
          }
        >
          Sugerir
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          id="draft-variant-price"
          label="Preço de venda "
          required
          inputMode="numeric"
          error={errors["priceCents"]}
          value={price}
          disabled={!permissions.canEditPrice}
          onChange={(event) => setPrice(maskMoney(event.target.value, price))}
        />
        {permissions.canSeeCost ? (
          <Field
            id="draft-variant-cost"
            label="Custo estimado "
            inputMode="numeric"
            placeholder="0,00"
            error={errors["costCents"]}
            value={cost}
            disabled={!permissions.canEditCost}
            onChange={(event) => setCost(maskMoney(event.target.value, cost))}
          />
        ) : null}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="draft-variant-supply">Fornecimento</Label>
          <Select value={supply} onValueChange={(value) => setSupply(value as Supply)}>
            <SelectTrigger id="draft-variant-supply">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(supplyLabels) as Supply[]).map((key) => (
                <SelectItem key={key} value={key}>
                  {supplyLabels[key]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {supply === Supply.MadeToOrder ? (
          <Field
            id="draft-variant-lead"
            label="Prazo estimado (dias úteis)"
            required
            inputMode="numeric"
            error={errors["leadTimeDays"]}
            value={lead}
            onChange={(event) => setLead(event.target.value)}
          />
        ) : null}
      </div>

      <div className="flex gap-2">
        <Button type="button" size="sm" disabled={isPending} onClick={apply}>
          <Check aria-hidden="true" />
          Adicionar
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onCancel}>
          <X aria-hidden="true" />
          Cancelar
        </Button>
      </div>
    </div>
  );
}
