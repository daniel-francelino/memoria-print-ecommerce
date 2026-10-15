import { type LucideIcon, RotateCcw, Save, Settings2 } from "lucide-react";
import type { KeyboardEvent, ReactNode } from "react";

import { FormError } from "@/components/shared/admin/auth-shell";
import { Button } from "@/components/shared/ui/button";
import type { useSettingForm } from "@/hooks/cms/settings/use-setting-form";
import type { Language } from "@/lib/shared/content/types";

import { LanguageScope } from "@/components/cms/editor/language-scope";
import { SectionCard } from "@/components/shared/admin/section-card";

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
    <SectionCard as="form" className="space-y-5 sm:p-6"
      ref={form.formRef}
      onSubmit={form.submit}
      onKeyDown={onKeyDown}
      noValidate
     
    >
      <div>
        <h2 className="flex items-center gap-2 heading-card text-foreground">
          <Icon className="size-5 text-muted-foreground" aria-hidden="true" />
          {title}
        </h2>
        {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {fields}
      <FormError message={form.error} />
      {canEdit ? (
        <div className="sticky bottom-0 z-5 -mx-5 -mb-5 flex flex-wrap items-center justify-end gap-3 rounded-b-2xl border-t border-border bg-card/95 px-5 py-3 backdrop-blur sm:-mx-6 sm:-mb-6 sm:px-6">
          {form.dirty ? (
            <Button type="button" variant="ghost" disabled={form.busy} onClick={form.discard}>
              <RotateCcw aria-hidden />
              Descartar
            </Button>
          ) : null}
          <Button type="submit" disabled={form.busy || !form.dirty} loading={form.busy} loadingLabel="Salvando…">
            <Save aria-hidden />
            Salvar
          </Button>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">{readOnlyText}</p>
      )}
    </SectionCard>
  );
}
