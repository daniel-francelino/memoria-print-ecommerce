import { useState } from "react";
import { Field } from "@/components/shared/admin/auth-shell";
import { ColorField } from "@/components/shared/ui/color-field";
import type { DraftOption, OptionValues } from "@/hooks/erp/catalog/use-category-attributes";
import { zodFieldErrors } from "@/lib/shared/forms";
import { optionFormSchema } from "@/lib/erp/catalog/schemas";
import { EditorActions } from "./category-attributes-field-shared";
import { applyOnEnter } from "@/lib/erp/catalog/sortable";

export function OptionEditor({
  idKey,
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  idKey: string;
  initial?: DraftOption;
  submitLabel: string;
  onSubmit: (values: OptionValues) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [shortCode, setShortCode] = useState(initial?.shortCode ?? "");
  const [swatch, setSwatch] = useState(initial?.swatch ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});

  function apply() {
    const parsed = optionFormSchema.safeParse({ name, shortCode, swatch });
    if (!parsed.success) {
      setErrors(zodFieldErrors(parsed.error));
      return;
    }
    onSubmit({
      name: parsed.data.name,
      shortCode: parsed.data.shortCode ?? "",
      swatch: parsed.data.swatch ?? "",
    });
  }

  return (
    <div className="space-y-3" onKeyDown={applyOnEnter(apply)}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          id={`option-name-${idKey}`}
          label="Nome"
          required
          error={errors["name"]}
          value={name}
          maxLength={40}
          autoFocus
          onChange={(event) => setName(event.target.value)}
        />
        <Field
          id={`option-code-${idKey}`}
          label="Código curto"
          hint="Entra no SKU sugerido: MP-arte-tamanho-papel-gramatura (ex.: A4, OFFSET, 170)."
          error={errors["shortCode"]}
          value={shortCode}
          maxLength={12}
          onChange={(event) => setShortCode(event.target.value)}
        />
        <div className="sm:col-span-2">
          <ColorField
            id={`option-swatch-${idKey}`}
            label="Cor"
            error={errors["swatch"]}
            value={swatch}
            onChange={setSwatch}
          />
        </div>
      </div>
      <EditorActions submitLabel={submitLabel} onSubmit={apply} onCancel={onCancel} />
    </div>
  );
}
