import { useRouter } from "@tanstack/react-router";
import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { useUnsavedChanges } from "@/hooks/use-unsaved-changes";
import { focusFirstInvalid } from "@/lib/forms";
import { settingSchemas, type SaveSettingInput } from "@/lib/site/schemas";
import { saveSiteSetting } from "@/lib/site/site.functions";
import {
  SUPPORTED_LANGUAGES,
  type Language,
  type SettingKey,
  type SettingRecord,
  type SiteSettingsMap,
} from "@/lib/site/types";

/**
 * State of the form of one settings group: the values, field errors keyed by their full path
 * (`text.pt`), the unsaved-changes guard, and saving with the group's version so nobody
 * overwrites someone else's edit. Remount the form (key it by `record.version`) after saving.
 */
export function useSettingForm<K extends SettingKey>(record: SettingRecord<K>) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [value, setValue] = useState<SiteSettingsMap[K]>(record.value);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const dirty = JSON.stringify(value) !== JSON.stringify(record.value);
  useUnsavedChanges(dirty);

  const update = (patch: Partial<SiteSettingsMap[K]>) =>
    setValue((current) => ({ ...current, ...patch }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setErrors({});

    const parsed = settingSchemas[record.key].safeParse(value);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) next[issue.path.join(".")] ??= issue.message;
      setErrors(next);
      focusFirstInvalid(formRef.current);
      return;
    }

    setBusy(true);
    try {
      const result = await saveSiteSetting({
        data: { key: record.key, value: parsed.data, version: record.version } as SaveSettingInput,
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      toast.success("Alterações salvas. Publique para levá-las ao site.");
      await router.invalidate();
    } catch {
      setError("Não foi possível salvar. Verifique sua conexão e tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  return { formRef, value, update, setValue, errors, error, busy, dirty, submit };
}

/** Errors of a translatable field, from the flat error map of a form (`base.pt`, `base.en`…). */
export const translatableErrors = (errors: Record<string, string>, base: string) =>
  Object.fromEntries(
    SUPPORTED_LANGUAGES.flatMap((lang) => {
      const message = errors[`${base}.${lang}`];
      return message ? [[lang, message]] : [];
    }),
  ) as Partial<Record<Language, string>>;
