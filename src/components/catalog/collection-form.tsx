import { useRouter } from "@tanstack/react-router";
import { Save } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Field, FormError } from "@/components/admin/auth-shell";
import { Button } from "@/components/ui/button";
import { DatePickerField } from "@/components/ui/date-picker-field";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CollectionProductsField } from "@/components/catalog/collection-products-field";
import {
  useCollectionProducts,
  type CollectionProductItem,
} from "@/hooks/use-collection-products";
import { useFormSubmit } from "@/hooks/use-form-submit";
import { bypassUnsavedGuard, useUnsavedChanges } from "@/hooks/use-unsaved-changes";
import {
  assignProducts,
  createCollection,
  updateCollection,
} from "@/lib/catalog/collections.functions";
import { collectionFormSchema } from "@/lib/catalog/schemas";

/** Name, description and launch date of a collection; creates when there is no `collection`. */
export function CollectionForm({
  collection,
  readOnly = false,
  products,
  canAssignProducts = false,
  onSaved,
  onStateChange,
  id,
}: {
  collection?: {
    id: string;
    name: string;
    description: string | null;
    launchDate: string | null;
    status?: string;
  };
  readOnly?: boolean;
  /** Products of the collection; when given, they are edited together with the form. */
  products?: { items: CollectionProductItem[]; visible: boolean };
  canAssignProducts?: boolean;
  onSaved?: () => void | Promise<void>;
  onStateChange?: (state: { dirty: boolean; busy: boolean }) => void;
  id?: string;
}) {
  const router = useRouter();
  const form = useFormSubmit();
  const [name, setName] = useState(collection?.name ?? "");
  const [description, setDescription] = useState(collection?.description ?? "");
  const [launchDate, setLaunchDate] = useState(collection?.launchDate ?? "");

  const productsDraft = useCollectionProducts(products?.items ?? []);

  const dirty =
    productsDraft.dirty ||
    name.trim() !== (collection?.name ?? "") ||
    description.trim() !== (collection?.description ?? "") ||
    launchDate !== (collection?.launchDate ?? "");
  useUnsavedChanges(dirty);
  useEffect(() => {
    onStateChange?.({ dirty, busy: form.busy });
  }, [dirty, form.busy, onStateChange]);

  async function saveProducts(
    collectionId: string,
    toAdd: CollectionProductItem[],
    toRemove: CollectionProductItem[],
  ) {
    const batches = [
      { mode: "add" as const, items: toAdd },
      { mode: "remove" as const, items: toRemove },
    ];
    for (const { mode, items } of batches) {
      for (let start = 0; start < items.length; start += 50) {
        const result = await assignProducts({
          data: {
            collectionId,
            mode,
            productIds: items.slice(start, start + 50).map((item) => item.id),
          },
        });
        if (!result.ok) {
          return {
            ok: false as const,
            message: `Os dados da coleção foram guardados, mas os produtos não: ${result.message}`,
          };
        }
      }
    }
    return { ok: true as const };
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const values = { name, description, launchDate };

    if (collection) {
      void form.submit(
        collectionFormSchema,
        values,
        async (data) => {
          const saved = await updateCollection({ data: { ...data, id: collection.id } });
          if (!saved.ok || !products?.visible) return saved;
          return saveProducts(collection.id, productsDraft.toAdd, productsDraft.toRemove);
        },
        async () => {
          toast.success("Coleção guardada.");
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
      collectionFormSchema,
      values,
      (data) => createCollection({ data }),
      async (result) => {
        if (onSaved) {
          toast.success("Coleção criada.");
          await onSaved();
          return;
        }
        toast.success("Coleção criada.");
        bypassUnsavedGuard();
        await router.navigate({
          to: "/admin/collections/$collectionId",
          params: { collectionId: result.id },
        });
      },
    );
  }

  return (
    <form
      id={id}
      ref={form.formRef}
      onSubmit={onSubmit}
      noValidate
      className={id ? "space-y-4" : "space-y-4 rounded-2xl border border-border bg-card p-5"}
    >
      <Field
        id="collection-name"
        label="Nome"
        required
        hint={`${name.length}/80 caracteres`}
        error={form.errors["name"]}
        value={name}
        disabled={readOnly || form.busy}
        maxLength={80}
        onChange={(event) => setName(event.target.value)}
      />
      <div className="space-y-1.5">
        <Label htmlFor="collection-description">Descrição</Label>
        <Textarea
          id="collection-description"
          value={description}
          disabled={readOnly || form.busy}
          maxLength={600}
          rows={3}
          aria-invalid={form.errors["description"] ? true : undefined}
          onChange={(event) => setDescription(event.target.value)}
        />
        <p
          className={
            form.errors["description"]
              ? "text-xs text-destructive"
              : "text-xs text-muted-foreground"
          }
        >
          {form.errors["description"] ?? `${description.length}/600 caracteres`}
        </p>
      </div>
      <DatePickerField
        id="collection-launch"
        label="Data de lançamento"
        clearable
        error={form.errors["launchDate"]}
        value={launchDate}
        disabled={readOnly || form.busy}
        onChange={setLaunchDate}
      />

      {collection && products ? (
        products.visible ? (
          <CollectionProductsField
            draft={productsDraft}
            canAssign={canAssignProducts && !readOnly}
            collectionActive={collection.status === "active"}
            disabled={form.busy}
          />
        ) : (
          <p className="text-sm text-muted-foreground">
            O seu perfil não inclui a consulta de produtos, por isso a lista não é apresentada.
          </p>
        )
      ) : null}

      <FormError message={form.error} />

      {readOnly || id ? null : (
        <div className="flex justify-end">
          <Button type="submit" disabled={form.busy || (!!collection && !dirty)}>
            <Save aria-hidden="true" />
            {form.busy ? "A salvar…" : "Salvar"}
          </Button>
        </div>
      )}
    </form>
  );
}
