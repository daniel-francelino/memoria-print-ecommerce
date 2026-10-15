import { useRouter } from "@tanstack/react-router";
import { Save } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Field, FormError } from "@/components/shared/admin/auth-shell";
import { TextAreaField } from "@/components/shared/admin/form-fields";
import { Button } from "@/components/shared/ui/button";
import { DatePickerField } from "@/components/shared/ui/date-picker-field";
import { CollectionProductsField } from "@/components/erp/catalog/collection-products-field";
import {
  useCollectionProducts,
  type CollectionProductItem,
} from "@/hooks/erp/catalog/use-collection-products";
import { useFormSubmit } from "@/hooks/shared/use-form-submit";
import { bypassUnsavedGuard, useUnsavedChanges } from "@/hooks/shared/use-unsaved-changes";
import { createCollection, saveCollection } from "@/lib/erp/catalog/collections.functions";
import { collectionFormSchema } from "@/lib/erp/catalog/schemas";
import type { CollectionStatus } from "@/lib/erp/catalog/types";
import { formClassName } from "@/lib/shared/utils";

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
    status?: CollectionStatus;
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

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const values = { name, description, launchDate };

    if (collection) {
      void form.submit(
        collectionFormSchema,
        values,
        (data) =>
          saveCollection({
            data: {
              ...data,
              id: collection.id,
              addProductIds: products?.visible ? productsDraft.toAdd.map((item) => item.id) : [],
              removeProductIds: products?.visible
                ? productsDraft.toRemove.map((item) => item.id)
                : [],
            },
          }),
        async () => {
          toast.success("Coleção salva.");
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
    <form id={id} ref={form.formRef} onSubmit={onSubmit} noValidate className={formClassName(!!id)}>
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
      <TextAreaField
        id="collection-description"
        label="Descrição"
        value={description}
        onValueChange={setDescription}
        maxLength={600}
        rows={3}
        error={form.errors["description"]}
        disabled={readOnly || form.busy}
      />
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
          <Button
            type="submit"
            disabled={form.busy || (!!collection && !dirty)}
            loading={form.busy}
          >
            <Save aria-hidden="true" />
            Salvar
          </Button>
        </div>
      )}
    </form>
  );
}
