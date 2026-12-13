import type { InputHTMLAttributes, ReactNode } from "react";
import { Input } from "@/components/shared/ui/input";
import { Label } from "@/components/shared/ui/label";
import { shopFieldFocusClass } from "@/components/site/shop/shop-styles";
import { cn } from "@/lib/shared/utils";

export function CheckoutField({
  name,
  label,
  error,
  wrapperClassName,
  inputClassName,
  hint,
  ...rest
}: {
  name: string;
  label: ReactNode;
  error?: string | undefined;
  wrapperClassName?: string | undefined;
  inputClassName?: string | undefined;
  hint?: ReactNode;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "name">) {
  const id = `checkout-${name}`;
  const errorId = `${id}-error`;
  return (
    <div className={cn("flex flex-col gap-2", wrapperClassName)}>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        className={cn("min-h-11", shopFieldFocusClass, inputClassName)}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        {...rest}
      />
      {hint}
      {error ? (
        <p id={errorId} className="text-sm text-terracota-escura">
          {error}
        </p>
      ) : null}
    </div>
  );
}
