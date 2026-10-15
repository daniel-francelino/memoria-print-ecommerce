import type { ReactNode } from "react";

import { CountryCombobox } from "@/components/shared/admin/country-combobox";
import { InfoTip } from "@/components/shared/admin/info-tip";
import { Input } from "@/components/shared/ui/input";
import { Label } from "@/components/shared/ui/label";
import {
  buildPhone,
  isPhoneCountry,
  nationalPhone,
  phoneCountries,
  type PhoneCountry,
} from "@/lib/shared/phone";
import { cn } from "@/lib/shared/utils";

/**
 * Phone with a country selector: the country brings the calling code and decides how the number is
 * written while it is typed. `value` is the international number (`+351912345678`) and `country`
 * the country chosen; changing the country keeps the digits typed and swaps the code.
 */
export function PhoneField({
  id,
  label,
  value,
  country,
  onChange,
  error,
  tip,
  required,
  disabled,
}: {
  id: string;
  label: string;
  value: string;
  country: string;
  onChange: (next: { phone: string; country: string }) => void;
  error?: string | undefined;
  tip?: { label: string; content: ReactNode } | undefined;
  required?: boolean;
  disabled?: boolean;
}) {
  const countries = phoneCountries();
  const selected: PhoneCountry | undefined =
    countries.find((item) => item.code === country) ?? countries[0];
  const code = selected?.code ?? "PT";
  const options = countries.map((item) => ({
    code: item.code,
    name: item.name,
    detail: item.dial,
  }));
  const national = nationalPhone(value, code);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5">
        <Label htmlFor={id}>
          {label}
          {required ? (
            <>
              {" "}
              <span aria-hidden className="text-destructive">
                *
              </span>
            </>
          ) : null}
        </Label>
        {tip ? <InfoTip label={tip.label}>{tip.content}</InfoTip> : null}
      </div>
      <div className="flex gap-2">
        <CountryCombobox
          ariaLabel="País do telefone"
          options={options}
          value={code}
          disabled={disabled ?? false}
          triggerLabel={selected?.dial}
          className="w-28 shrink-0"
          onChange={(next) => {
            if (!isPhoneCountry(next)) return;
            // The digits typed stay; only the calling code in front of them changes.
            onChange({ phone: buildPhone(national, next), country: next });
          }}
        />
        <Input
          id={id}
          name={id}
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          className={cn("h-11 min-w-0 flex-1 md:h-10", error && "border-destructive")}
          placeholder="Número"
          value={national}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          onChange={(event) =>
            onChange({ phone: buildPhone(event.target.value, code), country: code })
          }
        />
      </div>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
