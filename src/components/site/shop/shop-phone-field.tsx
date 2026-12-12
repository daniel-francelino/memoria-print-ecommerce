import { useId } from "react";
import type { CountryCode } from "libphonenumber-js/min";
import { Input } from "@/components/shared/ui/input";
import { Label } from "@/components/shared/ui/label";
import { PhoneCountrySelect } from "@/components/site/shop/phone-country-select";
import { shopFieldFocusClass } from "@/components/site/shop/shop-styles";
import {
  changePhoneCountry,
  changePhoneNational,
  type PhoneEdit,
} from "@/lib/site/shop/account/account-profile-form";
import { cn } from "@/lib/shared/utils";

export function ShopPhoneField({
  name,
  label,
  countryLabel,
  country,
  value,
  onChange,
  onBlur,
  error,
  disabled,
}: {
  name: string;
  label: string;
  countryLabel: string;
  country: CountryCode;
  value: string;
  onChange: (next: PhoneEdit) => void;
  onBlur?: (() => void) | undefined;
  error?: string | undefined;
  disabled?: boolean | undefined;
}) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <PhoneCountrySelect
          label={countryLabel}
          value={country}
          disabled={disabled}
          onChange={(next) => onChange(changePhoneCountry(value, next))}
          onBlur={onBlur}
        />
        <Input
          id={id}
          name={name}
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          enterKeyHint="done"
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(changePhoneNational(event.target.value, country))}
          onBlur={onBlur}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className={cn("min-h-11 min-w-0 flex-1", shopFieldFocusClass)}
        />
      </div>
      {error ? (
        <p id={errorId} className="text-sm text-terracota-escura">
          {error}
        </p>
      ) : null}
    </div>
  );
}
