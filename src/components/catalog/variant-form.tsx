import { useQuery } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Field, FormError } from "@/components/admin/auth-shell";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useFormSubmit } from "@/hooks/use-form-submit";
import { bypassUnsavedGuard, useUnsavedChanges } from "@/hooks/use-unsaved-changes";
import { saveVariantSchema } from "@/lib/catalog/schemas";
import { suggestSku } from "@/lib/catalog/sku";
import { supplyLabels, type ProductRef, type Supply, type Variant } from "@/lib/catalog/types";
import { getVariantAttributes, saveVariant } from "@/lib/catalog/variants.functions";
import { centsToEurosInput, maskMoney, parseEurosToCents } from "@/lib/format";

const NONE = "none";

/**
 * Create/edit form of a variation. `products` is only needed when there is no variation yet
 * (the product can then be chosen); the product of an existing variation never changes.
 */
export function VariantForm({
  variant,
  productId: initialProductId,
  products,
  canEdit,
  canEditPrice,
  canSeeCost,
  canEditCost,
  onSaved,
  onStateChange,
  id,
}: {
  variant?: Variant;
  productId?: string | undefined;
  products?: ProductRef[];
  canEdit: boolean;
  canEditPrice: boolean;
  canSeeCost: boolean;
  canEditCost: boolean;
  /** When given (side panel), the parent decides what happens after creating or saving. */
  onSaved?: (createdId?: string) => void | Promise<void>;
  onStateChange?: (state: { dirty: boolean; busy: boolean }) => void;
  /** Form id, so a button outside the form (the panel footer) can submit it. */
  id?: string;
}) {
  const router = useRouter();
  const form = useFormSubmit();

  const [productId, setProductId] = useState(variant?.productId ?? initialProductId ?? "");
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [sku, setSku] = useState(variant?.sku ?? "");
  const [price, setPrice] = useState(centsToEurosInput(variant?.priceCents ?? 0));
  const [cost, setCost] = useState(centsToEurosInput(variant?.costCents));
  const [supply, setSupply] = useState<Supply>(variant?.supply ?? "stock");
  const [lead, setLead] = useState(variant?.leadTimeDays ? String(variant.leadTimeDays) : "");

  const { data: attrs, isLoading: attrsLoading } = useQuery({
    queryKey: ["variant-attributes", productId],
    queryFn: () => getVariantAttributes({ data: { id: productId } }),
    enabled: productId !== "",
  });
  const attributes = attrs?.ok ? attrs.attributes : [];
  const productName = attrs?.ok ? attrs.product.name : (variant?.productName ?? "");
  const artCode = attrs?.ok ? attrs.product.artCode : "";

  // Start from the options the variation already has (attribute -> option).
  const [seeded, setSeeded] = useState(false);
  useEffect(() => {
    if (seeded || !variant || !attrs?.ok) return;
    const initial: Record<string, string> = {};
    for (const attribute of attrs.attributes) {
      const option = attribute.options.find((item) => variant.optionIds.includes(item.id));
      if (option) initial[attribute.id] = option.id;
    }
    setChosen(initial);
    setSeeded(true);
  }, [seeded, variant, attrs]);

  const optionIds = Object.values(chosen);
  const initialIds = [...(variant?.optionIds ?? [])].sort().join();
  const dirty =
    sku.trim() !== (variant?.sku ?? "") ||
    price !== centsToEurosInput(variant?.priceCents ?? 0) ||
    (canSeeCost && cost !== centsToEurosInput(variant?.costCents)) ||
    supply !== (variant?.supply ?? "stock") ||
    lead !== (variant?.leadTimeDays ? String(variant.leadTimeDays) : "") ||
    (variant ? seeded && [...optionIds].sort().join() !== initialIds : optionIds.length > 0);
  useUnsavedChanges(dirty);
  useEffect(() => {
    onStateChange?.({ dirty, busy: form.busy });
  }, [dirty, form.busy, onStateChange]);

  function onSuggest() {
    const picked = attributes.flatMap((attribute) => {
      const option = attribute.options.find((item) => item.id === chosen[attribute.id]);
      return option
        ? [{ attributeName: attribute.name, code: option.shortCode ?? option.name }]
        : [];
    });
    setSku(suggestSku(artCode, picked, productName));
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();

    const priceCents = parseEurosToCents(price);
    const costCents = parseEurosToCents(cost);
    const leadDays = lead.trim() === "" ? null : Number(lead);

    const values = {
      id: variant?.id ?? null,
      productId,
      sku,
      optionIds,
      priceCents: priceCents ?? Number.NaN,
      supply,
      leadTimeDays: leadDays === null ? null : Number.isFinite(leadDays) ? leadDays : Number.NaN,
      status: variant?.status ?? "active",
      // Only sent when the user may change costs; otherwise the cost stays untouched.
      ...(canEditCost ? { costCents: costCents === undefined ? Number.NaN : costCents } : {}),
      version: variant?.version ?? null,
    };

    void form.submit(
      saveVariantSchema,
      values,
      (data) => saveVariant({ data }),
      async (result) => {
        toast.success(variant ? "Variação guardada." : "Variação criada.");
        if (onSaved) {
          await onSaved(variant ? undefined : result.id);
          return;
        }
        if (variant) {
          await router.invalidate();
          return;
        }
        bypassUnsavedGuard();
        await router.navigate({
          to: "/admin/variants/$variantId",
          params: { variantId: result.id },
        });
      },
    );
  }

  const disabled = !canEdit || form.busy;

  return (
    <form
      id={id}
      ref={form.formRef}
      onSubmit={onSubmit}
      noValidate
      className={id ? "space-y-4" : "space-y-4 rounded-2xl border border-border bg-card p-5"}
    >
      <div className="space-y-1.5">
        <Label htmlFor="variant-product">
          Produto{" "}
          <span aria-hidden className="text-destructive">
            *
          </span>
        </Label>
        <Select
          value={productId}
          onValueChange={(value) => {
            setProductId(value);
            setChosen({});
          }}
          disabled={disabled || !!variant || !products}
        >
          <SelectTrigger
            id="variant-product"
            aria-invalid={form.errors["productId"] ? true : undefined}
          >
            <SelectValue placeholder="Escolher produto" />
          </SelectTrigger>
          <SelectContent>
            {(products ?? (attrs?.ok ? [attrs.product] : [])).map((product) => (
              <SelectItem key={product.id} value={product.id}>
                {product.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p
          className={
            form.errors["productId"] ? "text-xs text-destructive" : "text-xs text-muted-foreground"
          }
        >
          {form.errors["productId"] ??
            (variant
              ? "O produto de uma variação não muda."
              : "Produtos que não estão arquivados.")}
        </p>
      </div>

      {productId && attrsLoading ? (
        <div
          className="space-y-3 rounded-lg border border-border p-3"
          role="status"
          aria-busy="true"
          aria-label="A carregar as opções"
        >
          <Skeleton className="h-4 w-16" />
          <div className="grid gap-3 sm:grid-cols-2">
            <Skeleton className="h-16 w-full rounded-md" />
            <Skeleton className="h-16 w-full rounded-md" />
          </div>
        </div>
      ) : productId && attrs?.ok && attributes.length > 0 ? (
        <fieldset className="space-y-3 rounded-lg border border-border p-3" disabled={disabled}>
          <legend className="px-1 text-sm font-medium text-foreground">Opções</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {attributes.map((attribute) => {
              const current = attribute.options.find((item) => item.id === chosen[attribute.id]);
              return (
                <div key={attribute.id} className="space-y-1.5">
                  <Label htmlFor={`variant-attr-${attribute.id}`}>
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
                    <SelectTrigger id={`variant-attr-${attribute.id}`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>Nenhuma</SelectItem>
                      {attribute.options
                        .filter((option) => option.status === "active" || option.id === current?.id)
                        .map((option) => (
                          <SelectItem key={option.id} value={option.id}>
                            {option.name}
                            {option.status === "inactive" ? " (inativa)" : ""}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground">
            Uma opção por atributo. Sem opções, a variação é a variação «Padrão» do produto.
          </p>
        </fieldset>
      ) : null}

      <div className="flex items-end gap-2">
        <div className="flex-1">
          <Field
            id="variant-sku"
            label="SKU"
            required
            hint="3 a 40 caracteres: letras, números, ponto, hífen ou sublinhado. Único em toda a loja."
            error={form.errors["sku"]}
            value={sku}
            disabled={disabled}
            maxLength={40}
            onChange={(event) => setSku(event.target.value)}
          />
        </div>
        {!variant && productId ? (
          <Button
            type="button"
            variant="outline"
            className="mb-6 h-11 md:h-10"
            onClick={onSuggest}
            disabled={disabled}
          >
            Sugerir
          </Button>
        ) : null}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          id="variant-price"
          label="Preço de venda (€)"
          required
          inputMode="numeric"
          hint={
            canEditPrice
              ? "Tem de ser superior a zero para ativar o produto."
              : "Sem permissão para definir preços."
          }
          error={form.errors["priceCents"]}
          value={price}
          disabled={disabled || !canEditPrice}
          onChange={(event) => setPrice(maskMoney(event.target.value, price))}
        />
        {canSeeCost ? (
          <Field
            id="variant-cost"
            label="Custo estimado (€)"
            inputMode="numeric"
            placeholder="0,00"
            hint={canEditCost ? "Opcional. Vazio significa «desconhecido»." : "Só leitura."}
            error={form.errors["costCents"]}
            value={cost}
            disabled={disabled || !canEditCost}
            onChange={(event) => setCost(maskMoney(event.target.value, cost))}
          />
        ) : null}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="variant-supply">Fornecimento</Label>
          <Select
            value={supply}
            onValueChange={(value) => setSupply(value as Supply)}
            disabled={disabled}
          >
            <SelectTrigger id="variant-supply">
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
        {supply === "made_to_order" ? (
          <Field
            id="variant-lead"
            label="Prazo estimado (dias úteis)"
            required
            inputMode="numeric"
            error={form.errors["leadTimeDays"]}
            value={lead}
            disabled={disabled}
            onChange={(event) => setLead(event.target.value)}
          />
        ) : null}
      </div>

      <FormError message={form.error} />

      {canEdit && !id ? (
        <div className="flex justify-end">
          <Button type="submit" disabled={form.busy || (!!variant && !dirty)}>
            {form.busy ? "A guardar…" : variant ? "Salvar" : "Criar variação"}
          </Button>
        </div>
      ) : null}
    </form>
  );
}
