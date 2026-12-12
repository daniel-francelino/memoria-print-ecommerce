import { ChevronDown } from "lucide-react";
import { useId, useMemo } from "react";
import type { CountryCode } from "libphonenumber-js/min";
import { Input } from "@/components/shared/ui/input";
import { Label } from "@/components/shared/ui/label";
import { shopControlClass, shopFieldFocusClass } from "@/components/site/shop/shop-styles";
import { useShopLanguage } from "@/components/site/shop/use-shop-texts";
import { countryListFor } from "@/lib/shared/countries";
import { phoneCountries } from "@/lib/shared/phone";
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
  const language = useShopLanguage();
  const id = useId();
  const errorId = `${id}-error`;
  const options = useMemo(() => {
    const dials = new Map(phoneCountries().map((item) => [item.code, item.dial]));
    return countryListFor(language).flatMap((item) => {
      const dial = dials.get(item.code);
      return dial ? [{ code: item.code, dial, label: `${item.name} ${dial}` }] : [];
    });
  }, [language]);

  const dial = options.find((option) => option.code === country)?.dial ?? "";

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <div className="relative w-28 shrink-0 has-[:disabled]:opacity-60">
          <div
            aria-hidden
            className={cn(
              shopControlClass,
              "flex min-h-11 items-center justify-between gap-1 px-3 has-[~select:focus-visible]:ring-2 has-[~select:focus-visible]:ring-ring",
            )}
          >
            <span className="truncate">{`${country} ${dial}`}</span>
            <ChevronDown className="size-4 shrink-0 text-tinta-suave" />
          </div>
          <select
            aria-label={countryLabel}
            value={country}
            disabled={disabled}
            onChange={(event) =>
              onChange(changePhoneCountry(value, event.target.value as CountryCode))
            }
            onBlur={onBlur}
            className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
          >
            {options.map((option) => (
              <option key={option.code} value={option.code}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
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
