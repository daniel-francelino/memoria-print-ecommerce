import type { FormEvent, ReactNode } from "react";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { CheckoutField } from "@/components/site/shop/checkout-field";
import { siteButtonClass } from "@/lib/site/button-class";
import { isCompleteCode, normalizeCode } from "@/lib/site/shop/code-entry";

export function CodeEntry({
  name,
  label,
  submitLabel,
  value,
  onChange,
  onSubmit,
  busy,
  error,
  autoFocus,
  children,
}: {
  name: string;
  label: string;
  submitLabel: string;
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  busy: boolean;
  error?: string | undefined;
  autoFocus?: boolean | undefined;
  children?: ReactNode;
}) {
  const errorId = `checkout-${name}-error`;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit();
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <CheckoutField
        name={name}
        label={label}
        aria-invalid={error ? true : undefined}
        aria-describedby={errorId}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        autoFocus={autoFocus}
        value={value}
        onChange={(event) => onChange(normalizeCode(event.target.value))}
        required
      />
      <button
        type="submit"
        disabled={busy || !isCompleteCode(value)}
        className={siteButtonClass("md")}
      >
        {submitLabel}
      </button>
      <AccountMessage id={errorId} message={error} kind={AccountMessageKind.Error} />
      {children}
    </form>
  );
}
