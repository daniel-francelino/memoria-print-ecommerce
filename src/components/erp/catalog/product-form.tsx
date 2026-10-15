import { useQuery } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { Save } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Field, FormError } from "@/components/shared/admin/auth-shell";
import {
  SelectField,
  TextAreaField,
  type SelectOption,
} from "@/components/shared/admin/form-fields";
import { InfoTip } from "@/components/shared/admin/info-tip";
import { ProductAttributesField } from "@/components/erp/catalog/product-attributes-field";
import { ProductGalleryField } from "@/components/erp/catalog/product-gallery-field";
import {
  ProductVariantsField,
  type VariantsPermissions,
} from "@/components/erp/catalog/product-variants-field";
import { Button } from "@/components/shared/ui/button";
import { Label } from "@/components/shared/ui/label";
import { Switch } from "@/components/shared/ui/switch";
import { useFormSubmit } from "@/hooks/shared/use-form-submit";
import { useProductGallery } from "@/hooks/erp/catalog/use-product-gallery";
import { useProductVariants } from "@/hooks/erp/catalog/use-product-variants";
import { bypassUnsavedGuard, useUnsavedChanges } from "@/hooks/shared/use-unsaved-changes";
import {
  createProduct,
  listCategoryAttributes,
  saveProduct,
} from "@/lib/erp/catalog/products.functions";
import { forgetThumbs } from "@/hooks/erp/catalog/use-thumbs";
import { productFormSchema } from "@/lib/erp/catalog/schemas";
import { formClassName } from "@/lib/shared/utils";
import {
  offerLabels,
  type Offer,
  type Product,
  type ProductRef,
  type Variant,
} from "@/lib/erp/catalog/types";
import type { GalleryImage } from "@/lib/shared/media/types";

const NO_COLLECTION = "none";

const toOptions = (items: ProductRef[]): SelectOption[] =>
  items.map((item) => ({ value: item.id, label: item.name }));

/** Ficha of a product; creates when there is no `product`. */
export function ProductForm({
  product,
  categories,
  collections,
  readOnly = false,
  categoryLocked = false,
  attributesLocked = false,
  gallery,
  variants,
  onSaved,
  onStateChange,
  id,
}: {
  product?: Product;
  categories: ProductRef[];
  collections: ProductRef[];
  readOnly?: boolean;
  /** The category cannot change (product no longer a draft, or it already has variations). */
  categoryLocked?: boolean;
  /** The attributes cannot change (the product already has variations). */
  attributesLocked?: boolean;
  /** Images of the product; when given they are edited together with the form. */
  gallery?: { initial: GalleryImage[]; canEdit: boolean; canPick: boolean } | undefined;
  /** Variations of the product; when given they are edited together with the form. */
  variants?: { rows: Variant[]; permissions: VariantsPermissions; addAllowed: boolean } | undefined;
  /** When given (side panel), the form stays where it is after creating and the parent decides what to do. */
  onSaved?: (createdId?: string) => void | Promise<void>;
  onStateChange?: (state: { dirty: boolean; busy: boolean }) => void;
  /** Form id, so a button outside the form (the panel footer) can submit it. */
  id?: string;
}) {
  const router = useRouter();
  const form = useFormSubmit();

  const [name, setName] = useState(product?.name ?? "");
  const [categoryId, setCategoryId] = useState(product?.category?.id ?? "");
  const [collectionId, setCollectionId] = useState(product?.collection?.id ?? NO_COLLECTION);
  const [offer, setOffer] = useState<Offer>(product?.offer ?? "authorial");
  const [description, setDescription] = useState(product?.description ?? "");
  const [notes, setNotes] = useState(product?.customizationNotes ?? "");
  const [artApproval, setArtApproval] = useState(product?.requiresArtApproval ?? false);

  // Attributes of the chosen category. Required ones are always used; the rest are optional.
  const { data: categoryAttributes } = useQuery({
    queryKey: ["category-attributes", categoryId],
    queryFn: () => listCategoryAttributes({ data: { categoryId } }),
    enabled: categoryId !== "",
  });
  const attributes = categoryAttributes?.ok ? categoryAttributes.attributes : [];
  const [chosen, setChosen] = useState<string[]>(product?.attributeIds ?? []);
  const usedIds = [
    ...new Set([...attributes.filter((item) => item.required).map((item) => item.id), ...chosen]),
  ].filter((id) => attributes.some((item) => item.id === id));
  const initialUsed = [...(product?.attributeIds ?? [])].sort().join();

  // A new category brings its own attributes: start again from the required ones.
  useEffect(() => {
    if (categoryId !== (product?.category?.id ?? "")) setChosen([]);
  }, [categoryId, product?.category?.id]);

  // Keep the current category/collection selectable even if they were inactivated meanwhile.
  const categoryOptions =
    product?.category && !categories.some((item) => item.id === product.category?.id)
      ? [product.category, ...categories]
      : categories;
  const collectionOptions =
    product?.collection && !collections.some((item) => item.id === product.collection?.id)
      ? [product.collection, ...collections]
      : collections;

  function toggleAttribute(attributeId: string, checked: boolean) {
    setChosen((current) =>
      checked
        ? [...new Set([...current, attributeId])]
        : current.filter((value) => value !== attributeId),
    );
  }

  const galleryDraft = useProductGallery(gallery?.initial ?? []);
  const variantsDraft = useProductVariants(variants?.rows ?? []);

  const dirty =
    (!!gallery && galleryDraft.dirty) ||
    (!!variants && variantsDraft.dirty) ||
    name.trim() !== (product?.name ?? "") ||
    categoryId !== (product?.category?.id ?? "") ||
    collectionId !== (product?.collection?.id ?? NO_COLLECTION) ||
    offer !== (product?.offer ?? "authorial") ||
    description.trim() !== (product?.description ?? "") ||
    notes.trim() !== (product?.customizationNotes ?? "") ||
    artApproval !== (product?.requiresArtApproval ?? false) ||
    (!attributesLocked && attributes.length > 0 && [...usedIds].sort().join() !== initialUsed);
  useUnsavedChanges(dirty);
  useEffect(() => {
    onStateChange?.({ dirty, busy: form.busy });
  }, [dirty, form.busy, onStateChange]);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const values = {
      name,
      categoryId,
      collectionId: collectionId === NO_COLLECTION ? null : collectionId,
      offer,
      description,
      customizationNotes: notes,
      requiresArtApproval: artApproval,
      attributeIds: usedIds,
    };

    if (product) {
      void form.submit(
        productFormSchema,
        values,
        ({ attributeIds, ...data }) =>
          saveProduct({
            data: {
              ...data,
              id: product.id,
              // Locked once the product has variations: leave the set as it is.
              ...(attributesLocked ? {} : { attributeIds }),
              // Images and variations travel in the same request, and only when they changed.
              ...(gallery?.canEdit && galleryDraft.dirty ? { gallery: galleryDraft.payload } : {}),
              ...(variants && variantsDraft.dirty
                ? {
                    variants: variantsDraft.savePayload(
                      product.id,
                      variants.permissions.canEditCost,
                    ),
                  }
                : {}),
            },
          }),
        async () => {
          toast.success("Produto salvo.");
          forgetThumbs();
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
      productFormSchema,
      values,
      (data) => createProduct({ data }),
      async (result) => {
        toast.success("Produto criado como rascunho.");
        if (onSaved) {
          await onSaved(result.id);
          return;
        }
        bypassUnsavedGuard();
        await router.navigate({
          to: "/admin/products/$productId",
          params: { productId: result.id },
        });
      },
    );
  }

  const disabled = readOnly || form.busy;

  return (
    <form id={id} ref={form.formRef} onSubmit={onSubmit} noValidate className={formClassName(!!id)}>
      <Field
        id="product-name"
        label="Nome"
        required
        hint={`${name.length}/120 caracteres`}
        error={form.errors["name"]}
        value={name}
        disabled={disabled}
        maxLength={120}
        onChange={(event) => setName(event.target.value)}
      />

      {product ? (
        <Field
          id="product-art-code"
          label="Código da arte"
          hint="Gerado com o produto e fixo. Faz parte dos SKUs: MP-código-tamanho-papel-gramatura."
          value={product.artCode}
          readOnly
          disabled
        />
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          id="product-category"
          label="Categoria"
          required
          tip={
            categoryLocked
              ? {
                  label: "Porque não pode mudar",
                  content: "Não pode mudar depois de o produto sair de rascunho ou ter variações.",
                }
              : undefined
          }
          value={categoryId}
          onValueChange={setCategoryId}
          options={toOptions(categoryOptions)}
          placeholder="Escolher categoria"
          error={form.errors["categoryId"]}
          disabled={disabled || categoryLocked}
        />
        <SelectField
          id="product-collection"
          label="Coleção"
          value={collectionId}
          onValueChange={setCollectionId}
          options={[
            { value: NO_COLLECTION, label: "Sem coleção" },
            ...toOptions(collectionOptions),
          ]}
          disabled={disabled}
        />
      </div>

      {categoryId ? (
        <ProductAttributesField
          attributes={attributes}
          loading={!categoryAttributes}
          usedIds={usedIds}
          onToggle={toggleAttribute}
          locked={attributesLocked}
          disabled={disabled}
        />
      ) : null}

      <SelectField
        id="product-offer"
        label="Oferta"
        value={offer}
        onValueChange={(value) => setOffer(value as Offer)}
        options={(Object.keys(offerLabels) as Offer[]).map((key) => ({
          value: key,
          label: offerLabels[key],
        }))}
        disabled={disabled}
        triggerClassName="sm:w-60"
      />

      <div className="flex items-start gap-3">
        <Switch
          id="product-art-approval"
          checked={artApproval}
          disabled={disabled}
          onCheckedChange={setArtApproval}
          className="mt-0.5"
        />
        <div>
          <div className="flex items-center gap-1.5">
            <Label htmlFor="product-art-approval">Precisa de aprovação da arte</Label>
            <InfoTip label="Sobre a aprovação da arte">
              Ligado, a encomenda passa por briefing, criação e aprovação do cliente antes da
              produção. Desligado, vai direto para a produção.
            </InfoTip>
          </div>
        </div>
      </div>

      <TextAreaField
        id="product-description"
        label="Descrição"
        value={description}
        onValueChange={setDescription}
        maxLength={2000}
        rows={4}
        disabled={disabled}
      />

      <TextAreaField
        id="product-notes"
        label="Instruções de personalização"
        tip={{
          label: "O que são as instruções de personalização",
          content:
            "Diga ao cliente o que pode personalizar nesta peça e o que precisa de enviar, por exemplo um nome, uma data ou uma frase. Aparece em encomendas personalizadas.",
        }}
        value={notes}
        onValueChange={setNotes}
        maxLength={1000}
        rows={3}
        disabled={disabled}
      />

      {product && gallery ? (
        <ProductGalleryField
          draft={galleryDraft}
          canEdit={gallery.canEdit}
          canPick={gallery.canPick}
          disabled={form.busy}
        />
      ) : null}

      {product && variants ? (
        <ProductVariantsField
          productId={product.id}
          variants={variants.rows}
          draft={variantsDraft}
          permissions={variants.permissions}
          addAllowed={variants.addAllowed}
          disabled={form.busy}
        />
      ) : null}

      <FormError message={form.error} />

      {readOnly || id ? null : (
        <div className="flex justify-end">
          <Button type="submit" disabled={form.busy || (!!product && !dirty)}>
            {product ? <Save aria-hidden="true" /> : null}
            {form.busy ? "Salvando…" : product ? "Salvar" : "Criar produto"}
          </Button>
        </div>
      )}
    </form>
  );
}
