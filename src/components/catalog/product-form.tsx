import { useRouter } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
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
import { Textarea } from "@/components/ui/textarea";
import { useFormSubmit } from "@/hooks/use-form-submit";
import { bypassUnsavedGuard, useUnsavedChanges } from "@/hooks/use-unsaved-changes";
import { createProduct, updateProduct } from "@/lib/catalog/products.functions";
import { productFormSchema } from "@/lib/catalog/schemas";
import { offerLabels, type Offer, type Product, type ProductRef } from "@/lib/catalog/types";

const NO_COLLECTION = "none";

/** Ficha of a product; creates when there is no `product`. */
export function ProductForm({
  product,
  categories,
  collections,
  readOnly = false,
  categoryLocked = false,
}: {
  product?: Product;
  categories: ProductRef[];
  collections: ProductRef[];
  readOnly?: boolean;
  /** The category cannot change (product no longer a draft, or it already has variations). */
  categoryLocked?: boolean;
}) {
  const router = useRouter();
  const form = useFormSubmit();

  const [name, setName] = useState(product?.name ?? "");
  const [categoryId, setCategoryId] = useState(product?.category?.id ?? "");
  const [collectionId, setCollectionId] = useState(product?.collection?.id ?? NO_COLLECTION);
  const [offer, setOffer] = useState<Offer>(product?.offer ?? "authorial");
  const [description, setDescription] = useState(product?.description ?? "");
  const [notes, setNotes] = useState(product?.customizationNotes ?? "");

  // Keep the current category/collection selectable even if they were inactivated meanwhile.
  const categoryOptions =
    product?.category && !categories.some((item) => item.id === product.category?.id)
      ? [product.category, ...categories]
      : categories;
  const collectionOptions =
    product?.collection && !collections.some((item) => item.id === product.collection?.id)
      ? [product.collection, ...collections]
      : collections;

  const dirty =
    name.trim() !== (product?.name ?? "") ||
    categoryId !== (product?.category?.id ?? "") ||
    collectionId !== (product?.collection?.id ?? NO_COLLECTION) ||
    offer !== (product?.offer ?? "authorial") ||
    description.trim() !== (product?.description ?? "") ||
    notes.trim() !== (product?.customizationNotes ?? "");
  useUnsavedChanges(dirty);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const values = {
      name,
      categoryId,
      collectionId: collectionId === NO_COLLECTION ? null : collectionId,
      offer,
      description,
      customizationNotes: notes,
    };

    if (product) {
      void form.submit(
        productFormSchema,
        values,
        (data) => updateProduct({ data: { ...data, id: product.id } }),
        async () => {
          toast.success("Produto guardado.");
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
    <form
      ref={form.formRef}
      onSubmit={onSubmit}
      noValidate
      className="space-y-4 rounded-2xl border border-border bg-card p-5"
    >
      <Field
        id="product-name"
        label="Nome"
        required
        hint="Entre 2 e 120 caracteres."
        error={form.errors["name"]}
        value={name}
        disabled={disabled}
        maxLength={120}
        onChange={(event) => setName(event.target.value)}
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="product-category">
            Categoria{" "}
            <span aria-hidden className="text-destructive">
              *
            </span>
          </Label>
          <Select
            value={categoryId}
            onValueChange={setCategoryId}
            disabled={disabled || categoryLocked}
          >
            <SelectTrigger
              id="product-category"
              aria-invalid={form.errors["categoryId"] ? true : undefined}
              aria-required
            >
              <SelectValue placeholder="Escolher categoria" />
            </SelectTrigger>
            <SelectContent>
              {categoryOptions.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  {item.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p
            className={
              form.errors["categoryId"]
                ? "text-xs text-destructive"
                : "text-xs text-muted-foreground"
            }
          >
            {form.errors["categoryId"] ??
              (categoryLocked
                ? "Não pode mudar depois de o produto sair de rascunho ou ter variações."
                : "Só aparecem categorias ativas.")}
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="product-collection">Coleção</Label>
          <Select value={collectionId} onValueChange={setCollectionId} disabled={disabled}>
            <SelectTrigger id="product-collection">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_COLLECTION}>Sem coleção</SelectItem>
              {collectionOptions.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  {item.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">Opcional. Só aparecem coleções ativas.</p>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="product-offer">Oferta</Label>
        <Select
          value={offer}
          onValueChange={(value) => setOffer(value as Offer)}
          disabled={disabled}
        >
          <SelectTrigger id="product-offer" className="sm:w-60">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(offerLabels) as Offer[]).map((key) => (
              <SelectItem key={key} value={key}>
                {offerLabels[key]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="product-description">Descrição</Label>
        <Textarea
          id="product-description"
          value={description}
          disabled={disabled}
          maxLength={2000}
          rows={4}
          onChange={(event) => setDescription(event.target.value)}
        />
        <p className="text-xs text-muted-foreground">
          Opcional: explica a peça e o que está incluído.
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="product-notes">Instruções de personalização</Label>
        <Textarea
          id="product-notes"
          value={notes}
          disabled={disabled}
          maxLength={1000}
          rows={3}
          onChange={(event) => setNotes(event.target.value)}
        />
        <p className="text-xs text-muted-foreground">
          Opcional: orientações genéricas, sem dados de clientes.
        </p>
      </div>

      <FormError message={form.error} />

      {readOnly ? null : (
        <Button type="submit" disabled={form.busy || (!!product && !dirty)}>
          {form.busy ? "A guardar…" : product ? "Guardar alterações" : "Criar produto"}
        </Button>
      )}
    </form>
  );
}
