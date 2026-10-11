import { type LucideIcon, Save, Settings2 } from "lucide-react";
import type { ReactNode } from "react";

import { FormError } from "@/components/admin/auth-shell";
import { Button } from "@/components/ui/button";
import type { useSettingForm } from "@/hooks/use-setting-form";

/** Card of a settings group: title, description, fields and the save button. */
export function SettingFormCard({
  form,
  title,
  icon: Icon = Settings2,
  description,
  canEdit,
  readOnlyText = "Somente leitura: seu perfil não permite editar as configurações do site.",
  children,
}: {
  form: Pick<ReturnType<typeof useSettingForm>, "formRef" | "submit" | "error" | "busy" | "dirty">;
  title: string;
  /** Icon before the title; the generic settings icon when omitted. */
  icon?: LucideIcon;
  description?: string;
  canEdit: boolean;
  /** Shown instead of the save button when the person may not edit. */
  readOnlyText?: string;
  children: ReactNode;
}) {
  return (
    <form
      ref={form.formRef}
      onSubmit={form.submit}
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
      {children}
      <FormError message={form.error} />
      {canEdit ? (
        <div className="flex flex-wrap items-center justify-end gap-3">
          {form.dirty ? (
            <span className="text-xs text-muted-foreground">Alterações não salvas</span>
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
