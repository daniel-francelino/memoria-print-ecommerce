import type { ReactNode } from "react";

import { CountryCombobox } from "@/components/shared/admin/country-combobox";
import { InfoTip } from "@/components/shared/admin/info-tip";
import { Label } from "@/components/shared/ui/label";
import { countryList, countryOf } from "@/lib/shared/countries";

const options = () => countryList().map((item) => ({ code: item.code, name: item.name }));

/**
 * Country of an address, picked from a searchable list with flags. The address keeps the country's
 * name as text (as it always did), so a value written by hand before, such as "Portugal", still
 * shows as that country, and one that is not in the list is kept as it is until it is changed.
 */
export function CountryField({
  id,
  label,
  value,
  onValueChange,
  tip,
  disabled,
}: {
  id: string;
  label: string;
  value: string;
  onValueChange: (name: string) => void;
  tip?: { label: string; content: ReactNode } | undefined;
  disabled?: boolean;
}) {
  const match = countryOf(value);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5">
        <Label htmlFor={id}>{label}</Label>
        {tip ? <InfoTip label={tip.label}>{tip.content}</InfoTip> : null}
      </div>
      <CountryCombobox
        id={id}
        options={options()}
        value={match?.code ?? ""}
        disabled={disabled ?? false}
        // A name that is not in the list is shown as typed, without a flag.
        triggerLabel={match ? match.name : value.trim() !== "" ? value : undefined}
        clearLabel="Sem país"
        onChange={(code) =>
          onValueChange(countryList().find((item) => item.code === code)?.name ?? "")
        }
      />
    </div>
  );
}
