import { WaitlistForm } from "@/components/site/shop/waitlist-form";
import type { PublicMarket } from "@/lib/site/shop/catalog-types";
import {
  WAITLIST_COUNTRY_CODES,
  type WaitlistJoin,
  type WaitlistOutcome,
} from "@/lib/site/shop/waitlist-types";

export const CLOSED_COUNTRY_OPTION = "other";

const COUNTRY_LABEL = "País de entrega";
const LANGUAGE_LABEL = "Idioma";
const CLOSED_COUNTRY_LABEL = "Meu país não está na lista";
const CLOSED_COUNTRY_PICK_LABEL = "Qual é o seu país?";
const CLOSED_COUNTRY_PLACEHOLDER = "Escolha o país";
const DISPLAY_LOCALE = "pt-BR";
const FALLBACK_LOCALE = "pt-BR";

const selectClass =
  "h-10 w-full rounded-md border border-borda bg-areia-clara px-3 text-sm text-tinta focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

const regionNames = new Intl.DisplayNames([DISPLAY_LOCALE], { type: "region" });

export type MarketSelection = {
  country: string | null;
  locale: string;
  closedCountry: string | null;
};

export function MarketSelector({
  markets,
  value,
  onChange,
  onJoin,
}: {
  markets: PublicMarket[];
  value: MarketSelection;
  onChange: (next: MarketSelection) => void;
  onJoin: (input: WaitlistJoin) => Promise<WaitlistOutcome>;
}) {
  const enabled = markets.find((market) => market.countryCode === value.country) ?? null;
  const isClosed = value.country === CLOSED_COUNTRY_OPTION;
  const locales = enabled?.locales.length
    ? enabled.locales
    : [enabled?.defaultLocale ?? FALLBACK_LOCALE];
  const enabledCodes = new Set(markets.map((market) => market.countryCode));
  const closedCodes = WAITLIST_COUNTRY_CODES.filter((code) => !enabledCodes.has(code));

  const pickCountry = (country: string) => {
    const market = markets.find((item) => item.countryCode === country);
    onChange({
      country,
      locale: market?.defaultLocale ?? market?.locales[0] ?? value.locale,
      closedCountry: null,
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <label className="flex flex-col gap-2 text-sm text-tinta">
        {COUNTRY_LABEL}
        <select
          className={selectClass}
          value={value.country ?? ""}
          onChange={(event) => pickCountry(event.target.value)}
        >
          <option value="" disabled>
            {CLOSED_COUNTRY_PLACEHOLDER}
          </option>
          {markets.map((market) => (
            <option key={market.id} value={market.countryCode}>
              {market.name}
            </option>
          ))}
          <option value={CLOSED_COUNTRY_OPTION}>{CLOSED_COUNTRY_LABEL}</option>
        </select>
      </label>
      {enabled && locales.length > 1 ? (
        <label className="flex flex-col gap-2 text-sm text-tinta">
          {LANGUAGE_LABEL}
          <select
            className={selectClass}
            value={value.locale}
            onChange={(event) => onChange({ ...value, locale: event.target.value })}
          >
            {locales.map((locale) => (
              <option key={locale} value={locale}>
                {new Intl.DisplayNames([locale], { type: "language" }).of(locale) ?? locale}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {isClosed ? (
        <div className="flex flex-col gap-4">
          <label className="flex flex-col gap-2 text-sm text-tinta">
            {CLOSED_COUNTRY_PICK_LABEL}
            <select
              className={selectClass}
              value={value.closedCountry ?? ""}
              onChange={(event) => onChange({ ...value, closedCountry: event.target.value })}
            >
              <option value="" disabled>
                {CLOSED_COUNTRY_PLACEHOLDER}
              </option>
              {closedCodes.map((code) => (
                <option key={code} value={code}>
                  {regionNames.of(code) ?? code}
                </option>
              ))}
            </select>
          </label>
          {value.closedCountry ? (
            <WaitlistForm
              key={value.closedCountry}
              country={value.closedCountry}
              locale={value.locale}
              onJoin={onJoin}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
