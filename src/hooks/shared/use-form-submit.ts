import { useRef, useState } from "react";
import type { ZodType, ZodTypeDef } from "zod";

import { focusFirstInvalid, zodFieldErrors } from "@/lib/shared/forms";
import type { Failure } from "@/lib/shared/server-utils";

type Outcome = { ok: true } | Failure;

/**
 * Submit handling shared by the forms: validates with zod (field errors + focus on the first
 * one), blocks double submits, shows the server's message on failure and never touches the
 * values the user typed.
 */
export const useFormSubmit = () => {
  const formRef = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit<Input, Res extends Outcome>(
    schema: ZodType<Input, ZodTypeDef, unknown>,
    values: unknown,
    action: (data: Input) => Promise<Res>,
    onSuccess: (result: Extract<Res, { ok: true }>) => void | Promise<void>,
  ) {
    if (busy) return;
    setError(null);
    setErrors({});

    const parsed = schema.safeParse(values);
    if (!parsed.success) {
      setErrors(zodFieldErrors(parsed.error));
      focusFirstInvalid(formRef.current);
      return;
    }

    setBusy(true);
    let result: Res;
    try {
      result = await action(parsed.data);
    } catch {
      result = {
        ok: false,
        code: "unavailable",
        message: "Não foi possível salvar. Verifique sua conexão e tente novamente.",
      } as Res;
    } finally {
      setBusy(false);
    }

    if (!result.ok) {
      // The server names the fields at fault when it can: they are shown next to the fields.
      if (result.fields) {
        setErrors(result.fields);
        focusFirstInvalid(formRef.current);
      }
      setError(result.message);
      return;
    }
    await onSuccess(result as Extract<Res, { ok: true }>);
  }

  return { formRef, errors, error, busy, submit, setError };
};
