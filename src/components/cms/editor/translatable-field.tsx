import { FieldGroup } from "@/components/shared/admin/field-group";
import { WarningTip } from "@/components/shared/admin/warning-tip";
import { useEffect } from "react";
import { Input } from "@/components/shared/ui/input";
import { Label } from "@/components/shared/ui/label";
import { Textarea } from "@/components/shared/ui/textarea";
import { cn } from "@/lib/shared/utils";
import { LANGUAGE_LABELS } from "@/lib/shared/language";
import { offToneWords } from "@/lib/cms/publishing/checks";
import { SUPPORTED_LANGUAGES, type Language, type Translatable } from "@/lib/shared/content/types";
import { useLanguageScope } from "@/hooks/cms/editor/use-language-scope";

export function TranslatableField({
  id,
  label,
  value,
  onChange,
  maxLength,
  rows,
  required = false,
  activeLanguages,
  errors,
  hint,
  placeholders,
  disabled,
}: {
  id: string;
  label: string;
  value: Translatable;
  onChange: (language: Language, text: string) => void;
  maxLength: number;
  rows?: number;
  required?: boolean;
  activeLanguages: Language[];
  errors?: Partial<Record<Language, string>>;
  hint?: string;
  placeholders?: Partial<Translatable>;
  disabled?: boolean;
}) {
  const scope = useLanguageScope();
  const { report } = scope ?? {};
  const shown = scope ? [scope.language] : SUPPORTED_LANGUAGES;

  const inheritsPt = Boolean(placeholders?.pt);
  useEffect(() => {
    if (!report) return;
    const emptyFor = (lang: Language) =>
      required && !value[lang].trim() && !(lang === "pt" && inheritsPt);
    report(id, { pt: emptyFor("pt"), en: emptyFor("en"), es: emptyFor("es") });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report, id, required, value.pt, value.en, value.es, inheritsPt]);
  useEffect(() => () => report?.(id, null), [report, id]);

  return (
    <FieldGroup
      gap={scope ? "sm" : "md"}
      legend={
        <>
          {label}
          {required ? (
            <span aria-hidden className="text-destructive">
              *
            </span>
          ) : null}
        </>
      }
      tip={hint ? { label: `Sobre: ${label}`, content: hint } : undefined}
    >
      {shown.map((lang) => {
        const inputId = `${id}-${lang}`;
        const messageId = `${inputId}-message`;
        const text = value[lang];
        const active = activeLanguages.includes(lang);
        const error = errors?.[lang];
        const empty = !text.trim();
        const shownLength = (text || placeholders?.[lang] || "").length;
        const tone = offToneWords(text);
        const common = {
          id: inputId,
          name: inputId,
          value: text,
          maxLength,
          disabled,
          "aria-invalid": error ? true : undefined,
          "aria-required": lang === "pt" && required ? true : undefined,
          "aria-describedby": messageId,
          placeholder: placeholders?.[lang],
          lang,
          "data-empty": empty ? "true" : "false",
        } as const;

        return (
          <div key={lang} className="space-y-1.5">
            {scope && lang !== "pt" ? (
              <p className="rounded-xl bg-areia-clara px-3 py-2 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">{LANGUAGE_LABELS.pt}:</span>{" "}
                {value.pt.trim() || "ainda sem texto"}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              <Label
                htmlFor={inputId}
                className={cn("text-xs font-normal text-muted-foreground", scope ? "sr-only" : "")}
              >
                {LANGUAGE_LABELS[lang]}
              </Label>
              {!active ? (
                <span className="rounded-full bg-areia-escura px-2 py-0.5 text-xs text-muted-foreground">
                  Inativo
                </span>
              ) : lang !== "pt" && empty ? (
                <WarningTip label={`Faltando em ${LANGUAGE_LABELS[lang]}.`} />
              ) : null}
            </div>
            {rows ? (
              <Textarea
                {...common}
                rows={rows}
                onChange={(event) => onChange(lang, event.target.value)}
              />
            ) : (
              <Input
                {...common}
                className="h-11 md:h-10"
                onChange={(event) => onChange(lang, event.target.value)}
              />
            )}
            <div id={messageId} className="space-y-0.5">
              {error ? (
                <p className="text-xs text-destructive">{error}</p>
              ) : (
                <p
                  className={cn(
                    "text-xs",
                    shownLength >= maxLength * 0.9
                      ? "font-medium text-terracota-escura"
                      : "text-muted-foreground",
                  )}
                >
                  {shownLength}/{maxLength} caracteres
                  {shownLength >= maxLength ? " · limite atingido" : ""}
                </p>
              )}
              {tone.length > 0 ? (
                <WarningTip
                  label={`${tone.map((word) => `«${word}»`).join(", ")} foge ao tom de voz da marca.`}
                />
              ) : null}
            </div>
          </div>
        );
      })}
    </FieldGroup>
  );
}
