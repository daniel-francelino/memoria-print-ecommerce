import { CountryFlag } from "@/components/shared/admin/country-flag";
import { countryLabelOf, isCountryBucket } from "@/lib/analytics/overview/country-derive";

export function CountryName({ code }: { code: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      {isCountryBucket(code) ? (
        <span
          aria-hidden="true"
          className="inline-block h-3.5 w-5 shrink-0 rounded-[2px] border border-dashed border-tinta-suave"
        />
      ) : (
        <CountryFlag code={code} />
      )}
      {countryLabelOf(code)}
    </span>
  );
}
