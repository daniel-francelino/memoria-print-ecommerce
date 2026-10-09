import type { ReactNode } from "react";

import { CountryFlag } from "@/components/admin/country-flag";
import { InfoTip } from "@/components/admin/info-tip";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  buildPhone,
  isPhoneCountry,
  nationalPhone,
  phoneCountries,
  type PhoneCountry,
} from "@/lib/phone";
import { cn } from "@/lib/utils";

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
  disabled,
}: {
  id: string;
  label: string;
  value: string;
  country: string;
  onChange: (next: { phone: string; country: string }) => void;
  error?: string | undefined;
  tip?: { label: string; content: ReactNode } | undefined;
  disabled?: boolean;
}) {
  const countries = phoneCountries();
  const selected: PhoneCountry | undefined =
    countries.find((item) => item.code === country) ?? countries[0];
  const code = selected?.code ?? "PT";
  const national = nationalPhone(value, code);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5">
        <Label htmlFor={id}>{label}</Label>
        {tip ? <InfoTip label={tip.label}>{tip.content}</InfoTip> : null}
      </div>
      <div className="flex gap-2">
        <Select
          value={code}
          disabled={disabled ?? false}
          onValueChange={(next) => {
            if (!isPhoneCountry(next)) return;
            // The digits typed stay; only the calling code in front of them changes.
            onChange({ phone: buildPhone(national, next), country: next });
          }}
        >
          <SelectTrigger aria-label="País do telefone" className="h-11 w-28 shrink-0 md:h-10">
            <SelectValue>
              <span className="flex items-center gap-1.5">
                <CountryFlag code={code} />
                {selected?.dial}
              </span>
            </SelectValue>
          </SelectTrigger>
          <SelectContent className="max-h-72">
            {countries.map((item) => (
              <SelectItem key={item.code} value={item.code}>
                <span className="flex items-center gap-2">
                  <CountryFlag code={item.code} />
                  <span>{item.name}</span>
                  <span className="text-muted-foreground">{item.dial}</span>
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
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
