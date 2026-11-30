import type { InputHTMLAttributes } from "react";
import { Input } from "@/components/shared/ui/input";
import { Label } from "@/components/shared/ui/label";

export function CheckoutField({
  name,
  label,
  error,
  ...rest
}: {
  name: string;
  label: string;
  error?: string | undefined;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "name">) {
  const id = `checkout-${name}`;
  const errorId = `${id}-error`;
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        {...rest}
      />
      {error ? (
        <p id={errorId} className="text-sm text-terracota">
          {error}
        </p>
      ) : null}
    </div>
  );
}
