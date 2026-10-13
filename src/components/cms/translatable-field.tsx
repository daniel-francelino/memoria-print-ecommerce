import { TriangleAlert } from "lucide-react";
import { useEffect } from "react";

import { InfoTip } from "@/components/admin/info-tip";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { LANGUAGE_LABELS } from "@/lib/language";
import { offToneWords } from "@/lib/site/checks";
import { SUPPORTED_LANGUAGES, type Language, type Translatable } from "@/lib/site/types";

import { useLanguageScope } from "./language-scope";

/**
 * A text written in each language of the site, one line per language. Portuguese is the
 * reference; the other languages show «Faltando» while empty and active, and «Inativo» when the
 * site does not offer them. Words off the brand's tone of voice are warned about, never blocked.
 */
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
  /** Lines of the text area; a single-line input when omitted. */
  rows?: number;
  /** Portuguese is required. */
  required?: boolean;
  activeLanguages: Language[];
  /** Errors keyed by language. */
  errors?: Partial<Record<Language, string>>;
  hint?: string;
  /** Shown while a language is empty, e.g. the ERP value used for Portuguese. */
  placeholders?: Partial<Translatable>;
  disabled?: boolean;
}) {
  // Inside a form with language tabs only the chosen language is shown (Portuguese above it as a
  // reference); on its own (a dialog) every language is.
  const scope = useLanguageScope();
  const { report } = scope ?? {};
  const shown = scope ? [scope.language] : SUPPORTED_LANGUAGES;

  const inheritsPt = Boolean(placeholders?.pt);
  useEffect(() => {
    if (!report) return;
    // Only a required field counts as «missing»; Portuguese may inherit from the ERP.
    const emptyFor = (lang: Language) =>
      required && !value[lang].trim() && !(lang === "pt" && inheritsPt);
    report(id, { pt: emptyFor("pt"), en: emptyFor("en"), es: emptyFor("es") });
    // Only the three texts matter, not the object that holds them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report, id, required, value.pt, value.en, value.es, inheritsPt]);
  // Leaving the screen takes the field out of the count (once, not on every change).
  useEffect(() => () => report?.(id, null), [report, id]);

  return (
    <fieldset className={cn(scope ? "space-y-1.5" : "space-y-3")}>
      <legend className="text-sm font-medium text-foreground">
        {label}
        {required ? (
          <>
            {" "}
            <span aria-hidden className="text-destructive">
              *
            </span>
          </>
        ) : null}
        {hint ? (
          <>
            {" "}
            <InfoTip label={`Sobre: ${label}`}>{hint}</InfoTip>
          </>
        ) : null}
      </legend>

      {shown.map((lang) => {
        const inputId = `${id}-${lang}`;
        const messageId = `${inputId}-message`;
        const text = value[lang];
        const active = activeLanguages.includes(lang);
        const error = errors?.[lang];
        const empty = !text.trim();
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
              ) : lang === "pt" && empty && placeholders?.pt ? (
                <span className="rounded-full bg-azul/10 px-2 py-0.5 text-xs text-azul">
                  Herdado do ERP
                </span>
              ) : lang !== "pt" && empty ? (
                <span className="rounded-full bg-amarelo/15 px-2 py-0.5 text-xs text-terracota-escura">
                  Faltando
                </span>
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
                    text.length >= maxLength * 0.9
                      ? "font-medium text-terracota-escura"
                      : "text-muted-foreground",
                  )}
                >
                  {text.length}/{maxLength} caracteres
                  {text.length >= maxLength ? " · limite atingido" : ""}
                </p>
              )}
              {tone.length > 0 ? (
                <p className="flex items-center gap-1 text-xs text-terracota-escura">
                  <TriangleAlert className="size-3.5 shrink-0" aria-hidden />
                  {tone.map((word) => `«${word}»`).join(", ")} foge ao tom de voz da marca.
                </p>
              ) : null}
            </div>
          </div>
        );
      })}
    </fieldset>
  );
}
