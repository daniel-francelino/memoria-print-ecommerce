import { type LucideIcon, RotateCcw, Save, Settings2 } from "lucide-react";
import type { KeyboardEvent, ReactNode } from "react";

import { FormError } from "@/components/admin/auth-shell";
import { Button } from "@/components/ui/button";
import type { useSettingForm } from "@/hooks/use-setting-form";
import type { Language } from "@/lib/site/types";

import { LanguageScope } from "./language-scope";

/**
 * Card of a settings group: title, description, fields and the save bar. The bar sticks to the
 * bottom of the screen while the form is long, shows whether something is unsaved or wrong, and
 * Ctrl/Cmd+S saves. With `languages` the translatable fields show one language at a time, on tabs.
 */
export function SettingFormCard({
  form,
  title,
  icon: Icon = Settings2,
  description,
  canEdit,
  languages,
  readOnlyText = "Somente leitura: seu perfil não permite editar as configurações do site.",
  children,
}: {
  form: Pick<
    ReturnType<typeof useSettingForm>,
    "formRef" | "submit" | "error" | "errors" | "busy" | "dirty" | "discard"
  >;
  title: string;
  /** Icon before the title; the generic settings icon when omitted. */
  icon?: LucideIcon;
  description?: string;
  canEdit: boolean;
  /** The languages the site offers: shows them as tabs and one at a time in the fields. */
  languages?: Language[];
  /** Shown instead of the save bar when the person may not edit. */
  readOnlyText?: string;
  children: ReactNode;
}) {
  const errorCount = Object.keys(form.errors).length;

  function onKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (!canEdit || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "s") return;
    event.preventDefault();
    if (form.dirty && !form.busy) form.formRef.current?.requestSubmit();
  }

  const fields = languages ? (
    <LanguageScope languages={languages} errors={form.errors}>
      {children}
    </LanguageScope>
  ) : (
    children
  );

  return (
    <form
      ref={form.formRef}
      onSubmit={form.submit}
      onKeyDown={onKeyDown}
      noValidate
      className="space-y-5 rounded-2xl border border-border bg-card p-5 sm:p-6"
    >
      <div>
        <h2 className="flex items-center gap-2 font-display text-xl text-foreground">
          <Icon className="size-5 text-muted-foreground" aria-hidden="true" />
          {title}
        </h2>
        {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {fields}
      <FormError message={form.error} />
      {canEdit ? (
        <div className="sticky bottom-0 z-5 -mx-5 -mb-5 flex flex-wrap items-center justify-end gap-3 rounded-b-2xl border-t border-border bg-card/95 px-5 py-3 backdrop-blur sm:-mx-6 sm:-mb-6 sm:px-6">
          <p role="status" className="mr-auto text-xs text-muted-foreground">
            {errorCount > 0 ? (
              <span className="text-destructive">
                {errorCount === 1 ? "1 campo por corrigir" : `${errorCount} campos por corrigir`}
              </span>
            ) : form.dirty ? (
              "Alterações não salvas"
            ) : (
              "Tudo salvo"
            )}
          </p>
          {form.dirty ? (
            <Button type="button" variant="ghost" disabled={form.busy} onClick={form.discard}>
              <RotateCcw aria-hidden />
              Descartar
            </Button>
          ) : null}
          <Button type="submit" disabled={form.busy || !form.dirty}>
            <Save aria-hidden />
            {form.busy ? "Salvando…" : "Salvar"}
          </Button>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">{readOnlyText}</p>
      )}
    </form>
  );
}
