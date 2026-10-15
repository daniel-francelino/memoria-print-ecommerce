import { Eye, EyeOff } from "lucide-react";
import { useState, type ComponentProps, type ReactNode } from "react";

import logoMemoria from "@/assets/shared/logo-memoria-transparent.png";
import { Input } from "@/components/shared/ui/input";
import { Label } from "@/components/shared/ui/label";
import { SectionCard } from "@/components/shared/admin/section-card";

/** Centered frame for the authentication screens. */
export function AuthShell({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description?: string | undefined;
  children: ReactNode;
  footer?: ReactNode | undefined;
}) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-10">
      <img src={logoMemoria} alt="Memoria Print" className="mb-6 h-16 w-auto" />
      <SectionCard padding="lg" as="div" className="w-full max-w-md sm:p-8">
        <h1 className="heading-section text-foreground">{title}</h1>
        {description ? <p className="mt-2 text-sm text-muted-foreground">{description}</p> : null}
        <div className="mt-6">{children}</div>
      </SectionCard>
      {footer ? <div className="mt-5 text-sm text-muted-foreground">{footer}</div> : null}
    </main>
  );
}

type FieldExtras = {
  id: string;
  label: string;
  /** Message of the validation error, shown next to the field. */
  error?: string | undefined;
  /** Expected format or limits, shown under the field. */
  hint?: string | undefined;
};

/** Label, hint and error shared by the text and password fields. */
function FieldFrame({
  id,
  label,
  error,
  hint,
  required,
  children,
}: FieldExtras & { required?: boolean | undefined; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>
        {label}
        {required ? (
          <span aria-hidden className="ml-0.5 text-destructive">
            *
          </span>
        ) : null}
      </Label>
      {children}
      {hint && !error ? (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

const describedBy = (id: string, error?: string, hint?: string) =>
  error ? `${id}-error` : hint ? `${id}-hint` : undefined;

export function Field({ id, label, error, hint, ...props }: FieldExtras & ComponentProps<"input">) {
  return (
    <FieldFrame id={id} label={label} error={error} hint={hint} required={props.required}>
      <Input
        id={id}
        name={id}
        className="h-11 md:h-10"
        aria-invalid={error ? true : undefined}
        aria-required={props.required}
        aria-describedby={describedBy(id, error, hint)}
        {...props}
        required={false}
      />
    </FieldFrame>
  );
}

/** Password input with a button to show/hide what was typed. */
export function PasswordField({
  id,
  label,
  error,
  hint,
  ...props
}: FieldExtras & Omit<ComponentProps<"input">, "type">) {
  const [visible, setVisible] = useState(false);

  return (
    <FieldFrame id={id} label={label} error={error} hint={hint} required={props.required}>
      <div className="relative">
        <Input
          id={id}
          name={id}
          type={visible ? "text" : "password"}
          className="h-11 pr-11 md:h-10"
          aria-invalid={error ? true : undefined}
          aria-required={props.required}
          aria-describedby={describedBy(id, error, hint)}
          {...props}
          required={false}
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? "Esconder senha" : "Mostrar senha"}
          aria-pressed={visible}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
    </FieldFrame>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
    >
      {message}
    </p>
  );
}
