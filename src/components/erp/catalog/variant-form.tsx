import { useQuery } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { Save } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Field, FormError } from "@/components/shared/admin/auth-shell";
import { MoneyField, SelectField, TextField } from "@/components/shared/admin/form-fields";
import { InfoTip } from "@/components/shared/admin/info-tip";
import { Button } from "@/components/shared/ui/button";
import { SingleImageField } from "@/components/shared/media/single-image-field";
import { Skeleton } from "@/components/shared/ui/skeleton";
import { useFormSubmit } from "@/hooks/shared/use-form-submit";
import { useSingleImage } from "@/hooks/shared/media/use-single-image";
import { bypassUnsavedGuard, useUnsavedChanges } from "@/hooks/shared/use-unsaved-changes";
import { SKU_MAX_LENGTH, SKU_MESSAGE, SKU_PATTERN, saveVariantSchema } from "@/lib/erp/catalog/schemas";
import { suggestSku } from "@/lib/erp/catalog/sku";
import {
  supplyLabels,
  type ProductRef,
  Supply,
  type Variant,
  ActiveStatus,
} from "@/lib/erp/catalog/types";
import { getVariantAttributes, saveVariant } from "@/lib/erp/catalog/variants.functions";
import { centsToEurosInput, parseEurosToCents } from "@/lib/shared/format";
import { forgetThumbs } from "@/hooks/erp/catalog/use-thumbs";
import { saveVariantImage } from "@/lib/erp/catalog/media-links.functions";
import type { SingleImage } from "@/lib/shared/media/types";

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
  image,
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
  /** The variation's own image (edited and saved with the form); absent in the side panel. */
  image?: { initial: SingleImage | null; fallback: SingleImage | null; canPick: boolean };
  /** When given (side panel), the parent decides what happens after creating or saving. */
  onSaved?: (createdId?: string) => void | Promise<void>;
  onStateChange?: (state: { dirty: boolean; busy: boolean }) => void;
  /** Form id, so a button outside the form (the panel footer) can submit it. */
  id?: string;
}) {
  const router = useRouter();
  const form = useFormSubmit();

  const [productId, setProductId] = useState(variant?.productId ?? initialProductId ?? "");
  // Options the user changed (attribute -> option, null = cleared) on top of the variation's own.
  const [edits, setEdits] = useState<Record<string, string | null>>({});
  const [sku, setSku] = useState(variant?.sku ?? "");
  const [price, setPrice] = useState(centsToEurosInput(variant?.priceCents ?? 0));
  const [cost, setCost] = useState(centsToEurosInput(variant?.costCents));
  const [supply, setSupply] = useState<Supply>(variant?.supply ?? "stock");
  const [lead, setLead] = useState(variant?.leadTimeDays ? String(variant.leadTimeDays) : "");

  const imageDraft = useSingleImage(image?.initial ?? null);

  const { data: attrs, isLoading: attrsLoading } = useQuery({
    queryKey: ["variant-attributes", productId],
    queryFn: () => getVariantAttributes({ data: { id: productId } }),
    enabled: productId !== "",
  });
  const attributes = attrs?.ok ? attrs.attributes : [];
  const productName = attrs?.ok ? attrs.product.name : (variant?.productName ?? "");
  const artCode = attrs?.ok ? attrs.product.artCode : "";

  // The variation's current options (attribute -> option), then the user's edits on top.
  const chosen = useMemo(() => {
    const result: Record<string, string> = {};
    if (variant && attrs?.ok) {
      for (const attribute of attrs.attributes) {
        const option = attribute.options.find((item) => variant.optionIds.includes(item.id));
        if (option) result[attribute.id] = option.id;
      }
    }
    for (const [attributeId, optionId] of Object.entries(edits)) {
      if (optionId === null) delete result[attributeId];
      else result[attributeId] = optionId;
    }
    return result;
  }, [variant, attrs, edits]);

  const optionIds = Object.values(chosen);
  const initialIds = [...(variant?.optionIds ?? [])].sort().join();
  const dirty =
    (!!image && canEdit && imageDraft.dirty) ||
    sku.trim() !== (variant?.sku ?? "") ||
    price !== centsToEurosInput(variant?.priceCents ?? 0) ||
    (canSeeCost && cost !== centsToEurosInput(variant?.costCents)) ||
    supply !== (variant?.supply ?? "stock") ||
    lead !== (variant?.leadTimeDays ? String(variant.leadTimeDays) : "") ||
    (variant
      ? attrs?.ok === true && [...optionIds].sort().join() !== initialIds
      : optionIds.length > 0);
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
        if (image && canEdit && imageDraft.dirty) {
          const saved = await saveVariantImage({
            data: {
              variantId: result.id,
              versionId: imageDraft.versionId,
              alt: imageDraft.versionId ? imageDraft.alt : "",
            },
          });
          if (saved.ok) {
            imageDraft.reset();
            forgetThumbs();
          } else toast.error(`A variação foi salva, mas a imagem não: ${saved.message}`);
        }
        toast.success(variant ? "Variação salva." : "Variação criada.");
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
  // Live check once something is typed; an empty SKU is reported on save.
  const skuInvalid = sku.trim() !== "" && !SKU_PATTERN.test(sku.trim());

  return (
    <form
      id={id}
      ref={form.formRef}
      onSubmit={onSubmit}
      noValidate
      className={id ? "space-y-4" : "space-y-4 rounded-2xl border border-border bg-card p-5"}
    >
      <SelectField
        id="variant-product"
        label="Produto"
        required
        tip={
          variant
            ? { label: "Sobre o produto", content: "O produto de uma variação não muda." }
            : { label: "Sobre o produto", content: "Produtos que não estão arquivados." }
        }
        value={productId}
        onValueChange={(value) => {
          setProductId(value);
          setEdits({});
        }}
        options={(products ?? (attrs?.ok ? [attrs.product] : [])).map((product) => ({
          value: product.id,
          label: product.name,
        }))}
        placeholder="Escolher produto"
        error={form.errors["productId"]}
        disabled={disabled || !!variant || !products}
      />

      {productId && attrsLoading ? (
        <div
          className="space-y-3 rounded-lg border border-border p-3"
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
      ) : productId && attrs?.ok && attributes.length > 0 ? (
        <fieldset className="space-y-2 rounded-lg border border-border px-3 pb-3 pt-1" disabled={disabled}>
          <legend className="px-1 text-sm font-medium text-foreground">
            <span className="flex items-center gap-1.5">
              Opções
              <InfoTip label="Sobre as opções">
                Uma opção por atributo. Sem opções, a variação é a variação «Padrão» do produto.
              </InfoTip>
            </span>
          </legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {attributes.map((attribute) => (
              <SelectField
                key={attribute.id}
                id={`variant-attr-${attribute.id}`}
                label={attribute.name}
                required={attribute.required}
                value={chosen[attribute.id] ?? NONE}
                onValueChange={(value) =>
                  setEdits((previous) => ({
                    ...previous,
                    [attribute.id]: value === NONE ? null : value,
                  }))
                }
                options={[
                  { value: NONE, label: "Nenhuma" },
                  ...attribute.options
                    .filter(
                      (option) =>
                        option.status === ActiveStatus.Active || option.id === chosen[attribute.id],
                    )
                    .map((option) => ({
                      value: option.id,
                      label:
                        option.status === ActiveStatus.Inactive
                          ? `${option.name} (inativa)`
                          : option.name,
                    })),
                ]}
              />
            ))}
          </div>
        </fieldset>
      ) : null}

      <div className="flex items-end gap-2">
        <div className="flex-1">
          <TextField
            id="variant-sku"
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
            maxLength={SKU_MAX_LENGTH}
            error={form.errors["sku"] ?? (skuInvalid ? SKU_MESSAGE : undefined)}
            value={sku}
            disabled={disabled}
            onValueChange={setSku}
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
        <MoneyField
          id="variant-price"
          label="Preço de venda "
          required
          tip={
            canEditPrice
              ? {
                  label: "Sobre o preço de venda",
                  content: "Precisa ser superior a zero para ativar o produto.",
                }
              : { label: "Sobre o preço de venda", content: "Sem permissão para definir preços." }
          }
          error={form.errors["priceCents"]}
          value={price}
          disabled={disabled || !canEditPrice}
          onValueChange={setPrice}
        />
        {canSeeCost ? (
          <MoneyField
            id="variant-cost"
            label="Custo estimado "
            tip={{
              label: "Sobre o custo estimado",
              content: canEditCost ? "Opcional. Vazio significa «desconhecido»." : "Só leitura.",
            }}
            error={form.errors["costCents"]}
            value={cost}
            disabled={disabled || !canEditCost}
            onValueChange={setCost}
          />
        ) : null}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          id="variant-supply"
          label="Fornecimento"
          value={supply}
          onValueChange={(value) => setSupply(value as Supply)}
          options={(Object.keys(supplyLabels) as Supply[]).map((key) => ({
            value: key,
            label: supplyLabels[key],
          }))}
          disabled={disabled}
        />
        {supply === Supply.MadeToOrder ? (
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

      {variant && image ? (
        <SingleImageField
          draft={imageDraft}
          title="Imagem da variação"
          tip="Opcional, por exemplo a cor da t-shirt. Sem imagem própria, usa-se a principal do produto."
          fallback={image.fallback}
          canEdit={canEdit}
          canPick={image.canPick}
          disabled={form.busy}
        />
      ) : null}

      <FormError message={form.error} />

      {canEdit && !id ? (
        <div className="flex justify-end">
          <Button type="submit" disabled={form.busy || (!!variant && !dirty)}>
            {variant ? <Save aria-hidden="true" /> : null}
            {form.busy ? "Salvando…" : variant ? "Salvar" : "Criar variação"}
          </Button>
        </div>
      ) : null}
    </form>
  );
}
