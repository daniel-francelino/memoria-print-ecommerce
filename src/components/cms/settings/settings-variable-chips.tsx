import { useLanguageScope } from "@/components/cms/editor/language-scope";
import { Button } from "@/components/shared/ui/button";
import { type Language } from "@/lib/shared/content/types";

/** Buttons that put a variable at the end of the message in the language being edited. */
export function VariableChips({
  variables,
  onInsert,
  disabled,
}: {
  variables: string[];
  onInsert: (language: Language, variable: string) => void;
  disabled: boolean;
}) {
  const scope = useLanguageScope();
  if (!scope) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs text-muted-foreground">Inserir:</span>
      {variables.map((variable) => (
        <Button
          key={variable}
          type="button"
          size="sm"
          variant="outline"
          className="min-h-9"
          disabled={disabled}
          onClick={() => onInsert(scope.language, `{{${variable}}}`)}
        >
          {`{{${variable}}}`}
        </Button>
      ))}
    </div>
  );
}
