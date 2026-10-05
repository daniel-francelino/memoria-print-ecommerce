import { useRouter } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Field, FormError } from "@/components/admin/auth-shell";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useFormSubmit } from "@/hooks/use-form-submit";
import { bypassUnsavedGuard, useUnsavedChanges } from "@/hooks/use-unsaved-changes";
import { createCategory, updateCategory } from "@/lib/catalog/categories.functions";
import { categoryFormSchema } from "@/lib/catalog/schemas";

/** Name and description of a category; creates when there is no `category`, edits otherwise. */
export function CategoryForm({
  category,
  readOnly = false,
}: {
  category?: { id: string; name: string; description: string | null };
  readOnly?: boolean;
}) {
  const router = useRouter();
  const form = useFormSubmit();
  const [name, setName] = useState(category?.name ?? "");
  const [description, setDescription] = useState(category?.description ?? "");

  const dirty =
    name.trim() !== (category?.name ?? "") || description.trim() !== (category?.description ?? "");
  useUnsavedChanges(dirty);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const values = { name, description };

    if (category) {
      void form.submit(
        categoryFormSchema,
        values,
        (data) => updateCategory({ data: { ...data, id: category.id } }),
        async () => {
          toast.success("Categoria guardada.");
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
      ref={form.formRef}
      onSubmit={onSubmit}
      noValidate
      className="space-y-4 rounded-2xl border border-border bg-card p-5"
    >
      <Field
        id="category-name"
        label="Nome"
        required
        hint="Entre 2 e 60 caracteres."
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
          {form.errors["description"] ??
            "Opcional, até 200 caracteres. Só serve de apoio à equipa."}
        </p>
      </div>

      <FormError message={form.error} />

      {readOnly ? null : (
        <Button type="submit" disabled={form.busy || (!!category && !dirty)}>
          {form.busy ? "A guardar…" : category ? "Guardar alterações" : "Criar categoria"}
        </Button>
      )}
    </form>
  );
}
