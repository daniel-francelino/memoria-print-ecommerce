import { useRouter } from "@tanstack/react-router";
import { Save } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Field, FormError } from "@/components/admin/auth-shell";
import { CategoryAttributesField } from "@/components/catalog/category-attributes-field";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useCategoryAttributes } from "@/hooks/use-category-attributes";
import { useFormSubmit } from "@/hooks/use-form-submit";
import { bypassUnsavedGuard, useUnsavedChanges } from "@/hooks/use-unsaved-changes";
import {
  createCategory,
  saveCategoryStructure,
  updateCategory,
} from "@/lib/catalog/categories.functions";
import { categoryFormSchema } from "@/lib/catalog/schemas";
import type { Attribute } from "@/lib/catalog/types";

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

  async function save(values: { id: string; name: string; description?: string | undefined }) {
    try {
      return await updateCategory({ data: values });
    } catch {
      return {
        ok: false as const,
        message: "Não foi possível guardar. Verifique a ligação e tente novamente.",
      };
    }
  }

  async function saveAll(values: { id: string; name: string; description?: string | undefined }) {
    const saved = await save(values);
    if (!saved.ok || !attributes || !attributesDraft.dirty) return saved;
    try {
      return await saveCategoryStructure({
        data: { categoryId: values.id, attributes: attributesDraft.payload },
      });
    } catch {
      return {
        ok: false as const,
        message: "Não foi possível guardar os atributos. Verifique a ligação e tente novamente.",
      };
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const values = { name, description };

    if (category) {
      void form.submit(
        categoryFormSchema,
        values,
        (data) => saveAll({ ...data, id: category.id }),
        async () => {
          toast.success("Categoria guardada.");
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
      async (data) => {
        try {
          return await createCategory({ data });
        } catch {
          return {
            ok: false as const,
            message: "Não foi possível guardar. Verifique a ligação e tente novamente.",
          };
        }
      },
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
    <form
      id={id}
      ref={form.formRef}
      onSubmit={onSubmit}
      noValidate
      className={id ? "space-y-4" : "space-y-4 rounded-2xl border border-border bg-card p-5"}
    >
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
      <div className="space-y-1.5">
        <Label htmlFor="category-description">Descrição</Label>
        <Textarea
          id="category-description"
          value={description}
          disabled={readOnly || form.busy}
          maxLength={200}
          rows={2}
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
          {form.errors["description"] ?? `${description.length}/200 caracteres`}
        </p>
      </div>

      {category && attributes ? (
        <CategoryAttributesField draft={attributesDraft} canEdit={!readOnly} disabled={form.busy} />
      ) : null}

      <FormError message={form.error} />
      {!id && !readOnly ? (
        <div className="flex justify-end">
          <Button type="submit" disabled={form.busy || (!!category && !dirty)}>
            <Save aria-hidden="true" />
            {form.busy ? "A salvar…" : "Salvar"}
          </Button>
        </div>
      ) : null}
    </form>
  );
}
