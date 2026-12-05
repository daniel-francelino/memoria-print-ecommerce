import { useState } from "react";
import { Field } from "@/components/shared/admin/auth-shell";
import { Checkbox } from "@/components/shared/ui/checkbox";
import { Label } from "@/components/shared/ui/label";
import type { AttributeValues, DraftAttribute } from "@/hooks/erp/catalog/use-category-attributes";
import { zodFieldErrors } from "@/lib/shared/forms";
import { attributeFormSchema } from "@/lib/erp/catalog/schemas";
import { EditorActions } from "./category-attributes-field-shared";
import { applyOnEnter } from "@/lib/erp/catalog/sortable";

export function AttributeEditor({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial?: DraftAttribute;
  submitLabel: string;
  onSubmit: (values: AttributeValues) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [required, setRequired] = useState(initial?.required ?? false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const key = initial?.key ?? "new";

  function apply() {
    const parsed = attributeFormSchema.safeParse({ name, required });
    if (!parsed.success) {
      setErrors(zodFieldErrors(parsed.error));
      return;
    }
    onSubmit(parsed.data);
  }

  return (
    <div className="space-y-3" onKeyDown={applyOnEnter(apply)}>
      <Field
        id={`attribute-name-${key}`}
        label="Nome do atributo"
        required
        hint="Por exemplo: Tamanho, Cor, Papel."
        error={errors["name"]}
        value={name}
        maxLength={40}
        autoFocus
        onChange={(event) => setName(event.target.value)}
      />
      <div className="flex items-center gap-2">
        <Checkbox
          id={`attribute-required-${key}`}
          checked={required}
          onCheckedChange={(checked) => setRequired(checked === true)}
        />
        <Label htmlFor={`attribute-required-${key}`} className="text-sm font-normal">
          Obrigatório em todas as variações ativas
        </Label>
      </div>
      <EditorActions submitLabel={submitLabel} onSubmit={apply} onCancel={onCancel} />
    </div>
  );
}
