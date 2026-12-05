import type { ReactNode } from "react";
import { CountryCombobox } from "@/components/shared/admin/country-combobox";
import { InfoTip } from "@/components/shared/admin/info-tip";
import { Label } from "@/components/shared/ui/label";
import { countryList, countryOf } from "@/lib/shared/countries";

const options = () => countryList().map((item) => ({ code: item.code, name: item.name }));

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
        triggerLabel={match ? match.name : value.trim() !== "" ? value : undefined}
        clearLabel="Sem país"
        onChange={(code) =>
          onValueChange(countryList().find((item) => item.code === code)?.name ?? "")
        }
      />
    </div>
  );
}
