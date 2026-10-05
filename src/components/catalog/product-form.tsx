import { useQuery } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Field, FormError } from "@/components/admin/auth-shell";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import {
  createProduct,
  listCategoryAttributes,
  updateProduct,
} from "@/lib/catalog/products.functions";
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
  attributesLocked = false,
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

  const dirty =
    name.trim() !== (product?.name ?? "") ||
    categoryId !== (product?.category?.id ?? "") ||
    collectionId !== (product?.collection?.id ?? NO_COLLECTION) ||
    offer !== (product?.offer ?? "authorial") ||
    description.trim() !== (product?.description ?? "") ||
    notes.trim() !== (product?.customizationNotes ?? "") ||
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
      attributeIds: usedIds,
    };

    if (product) {
      void form.submit(
        productFormSchema,
        values,
        ({ attributeIds, ...data }) =>
          updateProduct({
            data: {
              ...data,
              id: product.id,
              // Locked once the product has variations: leave the set as it is.
              ...(attributesLocked ? {} : { attributeIds }),
            },
          }),
        async () => {
          toast.success("Produto guardado.");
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
    <form
      id={id}
      ref={form.formRef}
      onSubmit={onSubmit}
      noValidate
      className={id ? "space-y-4" : "space-y-4 rounded-2xl border border-border bg-card p-5"}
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

      {categoryId ? (
        <fieldset
          className="space-y-3 rounded-lg border border-border p-3"
          disabled={disabled || attributesLocked}
        >
          <legend className="px-1 text-sm font-medium text-foreground">
            Atributos das variações
          </legend>
          {attributes.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {categoryAttributes ? "Esta categoria não tem atributos ativos." : "A carregar…"}
            </p>
          ) : (
            <ul className="space-y-2">
              {attributes.map((attribute) => {
                const checked = usedIds.includes(attribute.id);
                return (
                  <li key={attribute.id} className="flex items-start gap-2">
                    <Checkbox
                      id={`product-attr-${attribute.id}`}
                      checked={checked}
                      disabled={attribute.required}
                      onCheckedChange={(next) =>
                        setChosen((current) =>
                          next === true
                            ? [...new Set([...current, attribute.id])]
                            : current.filter((id) => id !== attribute.id),
                        )
                      }
                      className="mt-0.5"
                    />
                    <Label
                      htmlFor={`product-attr-${attribute.id}`}
                      className="text-sm font-normal leading-snug"
                    >
                      {attribute.name}
                      {attribute.required ? (
                        <span className="ml-2 text-xs text-muted-foreground">
                          (obrigatório, sempre incluído)
                        </span>
                      ) : null}
                      <span className="ml-2 text-xs text-muted-foreground">
                        {attribute.optionCount === 1
                          ? "1 opção"
                          : `${attribute.optionCount} opções`}
                      </span>
                    </Label>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">
            {attributesLocked
              ? "Já não podem mudar porque o produto tem variações. Crie outro produto, se for preciso."
              : "Cada variação escolhe uma opção por cada atributo marcado."}
          </p>
        </fieldset>
      ) : null}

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

      {readOnly || id ? null : (
        <Button type="submit" disabled={form.busy || (!!product && !dirty)}>
          {form.busy ? "A guardar…" : product ? "Guardar alterações" : "Criar produto"}
        </Button>
      )}
    </form>
  );
}
