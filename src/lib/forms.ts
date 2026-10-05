import type { ZodError } from "zod";

/** First message for each field of a zod error, keyed by field name. */
export const zodFieldErrors = (error: ZodError) => {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) {
    const field = String(issue.path[0] ?? "form");
    errors[field] ??= issue.message;
  }
  return errors;
};

/** Moves focus to the first invalid field of the form, once the errors are rendered. */
export const focusFirstInvalid = (form: HTMLFormElement | null) => {
  if (!form) return;
  requestAnimationFrame(() => {
    form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  });
};
