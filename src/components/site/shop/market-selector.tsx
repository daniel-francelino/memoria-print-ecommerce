import { shopControlClass } from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { WaitlistForm } from "@/components/site/shop/waitlist-form";
import type { PublicMarket } from "@/lib/site/shop/catalog-types";
import {
  WAITLIST_COUNTRY_CODES,
  type WaitlistJoin,
  type WaitlistOutcome,
} from "@/lib/site/shop/waitlist-types";

export const CLOSED_COUNTRY_OPTION = "other";

const FALLBACK_LOCALE = "pt-PT";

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
  const texts = useShopTexts().market;
  const language = useShopLanguage();
  const regionNames = new Intl.DisplayNames([language], { type: "region" });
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
        {texts.country}
        <select
          className={shopControlClass}
          value={value.country ?? ""}
          onChange={(event) => pickCountry(event.target.value)}
        >
          <option value="" disabled>
            {texts.placeholder}
          </option>
          {markets.map((market) => (
            <option key={market.id} value={market.countryCode}>
              {market.name}
            </option>
          ))}
          <option value={CLOSED_COUNTRY_OPTION}>{texts.closedOption}</option>
        </select>
      </label>
      {enabled && locales.length > 1 ? (
        <label className="flex flex-col gap-2 text-sm text-tinta">
          {texts.language}
          <select
            className={shopControlClass}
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
            {texts.closedPick}
            <select
              className={shopControlClass}
              value={value.closedCountry ?? ""}
              onChange={(event) => onChange({ ...value, closedCountry: event.target.value })}
            >
              <option value="" disabled>
                {texts.placeholder}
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
