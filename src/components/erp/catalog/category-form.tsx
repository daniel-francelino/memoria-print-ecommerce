import { useRouter } from "@tanstack/react-router";
import { Save } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Field, FormError } from "@/components/shared/admin/auth-shell";
import { TextAreaField } from "@/components/shared/admin/form-fields";
import { CategoryAttributesField } from "@/components/erp/catalog/category-attributes-field";
import { Button } from "@/components/shared/ui/button";
import { useCategoryAttributes } from "@/hooks/erp/catalog/use-category-attributes";
import { useFormSubmit } from "@/hooks/shared/use-form-submit";
import { bypassUnsavedGuard, useUnsavedChanges } from "@/hooks/shared/use-unsaved-changes";
import { createCategory, saveCategory } from "@/lib/erp/catalog/categories.functions";
import { categoryFormSchema } from "@/lib/erp/catalog/schemas";
import { formClassName } from "@/lib/shared/utils";
import type { Attribute } from "@/lib/erp/catalog/types";

/** Name and description of a category; creates when there is no `category`, edits otherwise. */
export function CategoryForm({
  category,
  readOnly = false,
  attributes,
  onSaved,
  onStateChange,
  id,
}: {
  category?: { id: string; name: string; description: string | null };
  readOnly?: boolean;
  /** Attributes of the category; when given, they are edited together with the form. */
  attributes?: Attribute[];
  onSaved?: () => void | Promise<void>;
  onStateChange?: (state: { dirty: boolean; busy: boolean }) => void;
  /** Lets a panel footer submit this form without duplicating the primary action. */
  id?: string;
}) {
  const router = useRouter();
  const form = useFormSubmit();
  const [name, setName] = useState(category?.name ?? "");
  const [description, setDescription] = useState(category?.description ?? "");

  const attributesDraft = useCategoryAttributes(attributes ?? []);

  const dirty =
    attributesDraft.dirty ||
    name.trim() !== (category?.name ?? "") ||
    description.trim() !== (category?.description ?? "");
  useUnsavedChanges(dirty);
  useEffect(() => {
    onStateChange?.({ dirty, busy: form.busy });
  }, [dirty, form.busy, onStateChange]);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const values = { name, description };

    if (category) {
      void form.submit(
        categoryFormSchema,
        values,
        (data) =>
          saveCategory({
            data: {
              ...data,
              id: category.id,
              // The attribute tree only travels when it changed.
              ...(attributes && attributesDraft.dirty
                ? { attributes: attributesDraft.payload }
                : {}),
            },
          }),
        async () => {
          toast.success("Categoria salva.");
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
      categoryFormSchema,
      values,
      (data) => createCategory({ data }),
      async (result) => {
        if (onSaved) {
          toast.success("Categoria criada.");
          await onSaved();
          return;
        }
        toast.success("Categoria criada. Acrescente agora os atributos.");
        bypassUnsavedGuard();
        await router.navigate({
          to: "/admin/categories/$categoryId",
          params: { categoryId: result.id },
        });
      },
    );
  }

  return (
    <form id={id} ref={form.formRef} onSubmit={onSubmit} noValidate className={formClassName(!!id)}>
      <Field
        id="category-name"
        label="Nome"
        required
        hint={`${name.length}/60 caracteres`}
        error={form.errors["name"]}
        value={name}
        disabled={readOnly || form.busy}
        maxLength={60}
        onChange={(event) => setName(event.target.value)}
      />
      <TextAreaField
        id="category-description"
        label="Descrição"
        value={description}
        onValueChange={setDescription}
        maxLength={200}
        rows={2}
        error={form.errors["description"]}
        disabled={readOnly || form.busy}
      />

      {category && attributes ? (
        <CategoryAttributesField draft={attributesDraft} canEdit={!readOnly} disabled={form.busy} />
      ) : null}

      <FormError message={form.error} />
      {!id && !readOnly ? (
        <div className="flex justify-end">
          <Button type="submit" disabled={form.busy || (!!category && !dirty)} loading={form.busy} loadingLabel="Salvando…">
            <Save aria-hidden="true" />
            Salvar
          </Button>
        </div>
      ) : null}
    </form>
  );
}
