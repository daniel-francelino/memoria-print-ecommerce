import { useRouter } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Field, FormError } from "@/components/admin/auth-shell";
import { Button } from "@/components/ui/button";
import { DatePickerField } from "@/components/ui/date-picker-field";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useFormSubmit } from "@/hooks/use-form-submit";
import { bypassUnsavedGuard, useUnsavedChanges } from "@/hooks/use-unsaved-changes";
import { createCollection, updateCollection } from "@/lib/catalog/collections.functions";
import { collectionFormSchema } from "@/lib/catalog/schemas";

/** Name, description and launch date of a collection; creates when there is no `collection`. */
export function CollectionForm({
  collection,
  readOnly = false,
}: {
  collection?: { id: string; name: string; description: string | null; launchDate: string | null };
  readOnly?: boolean;
}) {
  const router = useRouter();
  const form = useFormSubmit();
  const [name, setName] = useState(collection?.name ?? "");
  const [description, setDescription] = useState(collection?.description ?? "");
  const [launchDate, setLaunchDate] = useState(collection?.launchDate ?? "");

  const dirty =
    name.trim() !== (collection?.name ?? "") ||
    description.trim() !== (collection?.description ?? "") ||
    launchDate !== (collection?.launchDate ?? "");
  useUnsavedChanges(dirty);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const values = { name, description, launchDate };

    if (collection) {
      void form.submit(
        collectionFormSchema,
        values,
        (data) => updateCollection({ data: { ...data, id: collection.id } }),
        async () => {
          toast.success("Coleção guardada.");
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
        toast.success("Coleção criada como rascunho.");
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
      ref={form.formRef}
      onSubmit={onSubmit}
      noValidate
      className="space-y-4 rounded-2xl border border-border bg-card p-5"
    >
      <Field
        id="collection-name"
        label="Nome"
        required
        hint="Entre 2 e 80 caracteres."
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
          {form.errors["description"] ??
            "Opcional: a história ou o tema da coleção, até 600 caracteres."}
        </p>
      </div>
      <DatePickerField
        id="collection-launch"
        label="Data de lançamento"
        hint="Opcional e informativa; não publica nada."
        clearable
        error={form.errors["launchDate"]}
        value={launchDate}
        disabled={readOnly || form.busy}
        onChange={setLaunchDate}
      />

      <FormError message={form.error} />

      {readOnly ? null : (
        <Button type="submit" disabled={form.busy || (!!collection && !dirty)}>
          {form.busy ? "A guardar…" : collection ? "Guardar alterações" : "Criar coleção"}
        </Button>
      )}
    </form>
  );
}
