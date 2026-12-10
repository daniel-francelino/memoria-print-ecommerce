import type { FormEvent, ReactNode } from "react";
import { REGEXP_ONLY_DIGITS } from "input-otp";
import { Check } from "lucide-react";
import { FieldGroup } from "@/components/shared/admin/field-group";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { BusySpinner } from "@/components/site/shop/busy-spinner";
import { InputOTP } from "@/components/shared/ui/input-otp";
import { Label } from "@/components/shared/ui/label";
import { CodeSlots } from "@/components/site/shop/code-slots";
import { useBusyFocusReturn } from "@/components/site/shop/use-busy-focus-return";
import {
  shopButtonContentClass,
  shopButtonIconClass,
  shopPrimaryDisabledClass,
} from "@/components/site/shop/shop-styles";
import { siteButtonClass } from "@/lib/site/button-class";
import { cn } from "@/lib/shared/utils";
import { CODE_LENGTH, isCompleteCode, normalizeCode } from "@/lib/site/shop/code-entry";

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
  const fieldId = `checkout-${name}`;
  const errorId = `${fieldId}-error`;
  useBusyFocusReturn(busy);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit();
  };

  return (
    <form onSubmit={submit} aria-busy={busy} className="flex flex-col gap-4">
      <FieldGroup legend={label} hideLegend disabled={busy} bodyClassName="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor={fieldId}>{label}</Label>
          <InputOTP
            id={fieldId}
            name={name}
            maxLength={CODE_LENGTH}
            pattern={REGEXP_ONLY_DIGITS}
            pasteTransformer={normalizeCode}
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus={autoFocus}
            value={value}
            onChange={(next) => onChange(normalizeCode(next))}
            aria-label={label}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            containerClassName="w-full"
          >
            <CodeSlots invalid={Boolean(error)} />
          </InputOTP>
        </div>
        <button
          type="submit"
          disabled={busy || !isCompleteCode(value)}
          className={siteButtonClass("md", cn(shopButtonContentClass, shopPrimaryDisabledClass))}
        >
          {busy ? <BusySpinner /> : <Check className={shopButtonIconClass} aria-hidden />}
          {submitLabel}
        </button>
        <AccountMessage id={errorId} message={error} kind={AccountMessageKind.Error} />
        {children}
      </FieldGroup>
    </form>
  );
}
