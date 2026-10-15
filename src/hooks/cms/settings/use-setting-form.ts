import { useRouter } from "@tanstack/react-router";
import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import type { ZodType, ZodTypeDef } from "zod";

import { useUnsavedChanges } from "@/hooks/shared/use-unsaved-changes";
import { focusFirstInvalid } from "@/lib/shared/forms";
import { settingSchemas, type SaveSettingInput } from "@/lib/shared/content/schemas";
import { saveSiteSetting } from "@/lib/cms/settings/site.functions";
import {
  SUPPORTED_LANGUAGES,
  type Language,
  type SettingKey,
  type SettingRecord,
  type SiteSettingsMap,
} from "@/lib/shared/content/types";
import type { Failure } from "@/lib/shared/server-utils";

type Outcome = { ok: true } | Failure;

/**
 * State of a CMS form whose value is one object: the values, field errors keyed by their full
 * path (`text.pt`), the unsaved-changes guard, and saving (the server checks the version, so
 * nobody overwrites someone else's edit). After saving, the route data is reloaded: remount the
 * form (key it by the record's version) so it starts from what was stored.
 */
export function useCmsForm<V extends object, Parsed>({
  initial,
  schema,
  save,
}: {
  initial: V;
  /** Validates the value; the parsed output is what `save` receives. */
  schema: ZodType<Parsed, ZodTypeDef, unknown>;
  save: (value: Parsed) => Promise<Outcome>;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [value, setValue] = useState<V>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const dirty = JSON.stringify(value) !== JSON.stringify(initial);
  useUnsavedChanges(dirty);

  const update = (patch: Partial<V>) => setValue((current) => ({ ...current, ...patch }));

  /** Throws away what was typed and goes back to what is saved. */
  function discard() {
    setValue(initial);
    setErrors({});
    setError(null);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setErrors({});

    const parsed = schema.safeParse(value);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) next[issue.path.join(".")] ??= issue.message;
      setErrors(next);
      focusFirstInvalid(formRef.current);
      return;
    }

    setBusy(true);
    try {
      const result = await save(parsed.data);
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

  return { formRef, value, update, setValue, errors, error, busy, dirty, submit, discard };
}

/** Form of one settings group, saved with the group's version. */
export function useSettingForm<K extends SettingKey>(record: SettingRecord<K>) {
  return useCmsForm<SiteSettingsMap[K], unknown>({
    initial: record.value,
    schema: settingSchemas[record.key] as ZodType<unknown, ZodTypeDef, unknown>,
    save: (value) =>
      saveSiteSetting({
        data: { key: record.key, value, version: record.version } as SaveSettingInput,
      }),
  });
}

/** Errors of a translatable field, from the flat error map of a form (`base.pt`, `base.en`…). */
export const translatableErrors = (errors: Record<string, string>, base: string) =>
  Object.fromEntries(
    SUPPORTED_LANGUAGES.flatMap((lang) => {
      const message = errors[`${base}.${lang}`];
      return message ? [[lang, message]] : [];
    }),
  ) as Partial<Record<Language, string>>;
