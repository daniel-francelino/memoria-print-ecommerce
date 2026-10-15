import { InfoTip } from "@/components/shared/admin/info-tip";
import { Checkbox } from "@/components/shared/ui/checkbox";
import { Label } from "@/components/shared/ui/label";

export type AttributeChoice = {
  id: string;
  name: string;
  required: boolean;
  optionCount: number;
};

/** Attributes of a category that the product's variations pick an option from. */
export function ProductAttributesField({
  attributes,
  loading,
  usedIds,
  onToggle,
  locked,
  disabled,
}: {
  attributes: AttributeChoice[];
  loading: boolean;
  usedIds: string[];
  onToggle: (attributeId: string, checked: boolean) => void;
  locked: boolean;
  disabled: boolean;
}) {
  return (
    <fieldset
      className="space-y-2 rounded-lg border border-border px-3 pb-3 pt-1"
      disabled={disabled || locked}
    >
      <legend className="px-1 text-sm font-medium text-foreground">
        <span className="inline-flex items-center gap-1.5">
          Atributos das variações
          {locked ? (
            <InfoTip label="Porque não podem mudar">
              Não podem mais mudar porque o produto tem variações. Crie outro produto, se for
              preciso.
            </InfoTip>
          ) : null}
        </span>
      </legend>
      {attributes.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {loading ? "Carregando…" : "Esta categoria não tem atributos ativos."}
        </p>
      ) : (
        <ul className="space-y-2">
          {attributes.map((attribute) => (
            <li key={attribute.id} className="flex items-start gap-2">
              <Checkbox
                id={`product-attr-${attribute.id}`}
                checked={usedIds.includes(attribute.id)}
                disabled={attribute.required}
                onCheckedChange={(next) => onToggle(attribute.id, next === true)}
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
                  {attribute.optionCount === 1 ? "1 opção" : `${attribute.optionCount} opções`}
                </span>
              </Label>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">
        {locked ? "" : "Cada variação escolhe uma opção por cada atributo marcado."}
      </p>
    </fieldset>
  );
}
