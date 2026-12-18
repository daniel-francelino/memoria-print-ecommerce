import { useId } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { CountryFlag } from "@/components/shared/admin/country-flag";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/shared/ui/popover";
import { RadioGroup, RadioGroupItem } from "@/components/shared/ui/radio-group";
import { siteFocusRingClass } from "@/components/site/shop/shop-styles";
import { useCurrencyChange } from "@/components/site/shop/use-currency-change";
import { useSelectedCurrency } from "@/components/site/shop/use-selected-currency";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import {
  isSupportedLanguage,
  LANGUAGE_LABELS,
  SUPPORTED_LANGUAGES,
  type Language,
} from "@/lib/shared/language";
import { cn } from "@/lib/shared/utils";
import { persistPreferredLanguage } from "@/lib/site/shop/account/account-preferences-sync";
import { currencyFlag, SHOP_LANGUAGE_FLAGS } from "@/lib/site/shop/preference-flags";

export function PreferencesMenu({
  onLanguageChange,
}: {
  onLanguageChange: (next: Language) => void;
}) {
  const queryClient = useQueryClient();
  const texts = useShopTexts().preferences;
  const language = useShopLanguage();
  const { released, currency } = useSelectedCurrency();
  const changeCurrency = useCurrencyChange();
  const languageLabelId = useId();
  const currencyLabelId = useId();
  const shownCurrency = released.length > 1 ? currency : undefined;
  const triggerText = [language.toUpperCase(), shownCurrency?.code].filter(Boolean).join(" · ");
  const triggerCurrencyFlag = shownCurrency ? currencyFlag(shownCurrency.code) : null;

  return (
    <Popover>
      <PopoverTrigger
        className={cn(
          siteFocusRingClass,
          "flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-borda px-2.5 py-1.5 text-sm font-medium text-tinta-suave transition-colors hover:border-terracota hover:text-terracota sm:gap-2 sm:px-3",
        )}
        aria-label={`${texts.trigger}: ${triggerText}`}
      >
        <CountryFlag code={SHOP_LANGUAGE_FLAGS[language]} />
        {language.toUpperCase()}
        {shownCurrency ? (
          <span className="hidden items-center gap-2 sm:flex">
            <span aria-hidden>·</span>
            {triggerCurrencyFlag ? <CountryFlag code={triggerCurrencyFlag} /> : null}
            {shownCurrency.code}
          </span>
        ) : null}
        <ChevronDown aria-hidden className="size-3.5" />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 space-y-5 bg-areia-clara text-tinta">
        <section className="space-y-2">
          <h2 id={languageLabelId} className="text-sm font-semibold">
            {texts.language}
          </h2>
          <RadioGroup
            aria-labelledby={languageLabelId}
            value={language}
            onValueChange={(value) => {
              if (!isSupportedLanguage(value) || value === language) return;
              void persistPreferredLanguage(queryClient, value);
              onLanguageChange(value);
            }}
          >
            {SUPPORTED_LANGUAGES.map((code) => (
              <label key={code} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
                <RadioGroupItem value={code} />
                <CountryFlag code={SHOP_LANGUAGE_FLAGS[code]} />
                {LANGUAGE_LABELS[code]}
              </label>
            ))}
          </RadioGroup>
        </section>
        {shownCurrency ? (
          <section className="space-y-2">
            <h2 id={currencyLabelId} className="text-sm font-semibold">
              {texts.currency}
            </h2>
            <RadioGroup
              aria-labelledby={currencyLabelId}
              value={currency?.code ?? ""}
              onValueChange={(code) => void changeCurrency(code)}
            >
              {released.map((item) => (
                <label
                  key={item.code}
                  className="flex min-h-11 cursor-pointer items-center gap-3 text-sm"
                >
                  <RadioGroupItem value={item.code} />
                  {currencyFlag(item.code) ? (
                    <CountryFlag code={currencyFlag(item.code) ?? ""} />
                  ) : null}
                  {item.code} - {item.name}
                </label>
              ))}
            </RadioGroup>
          </section>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
