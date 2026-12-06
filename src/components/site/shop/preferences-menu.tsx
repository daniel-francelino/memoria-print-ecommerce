import { useId } from "react";
import { ChevronDown } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/shared/ui/popover";
import { RadioGroup, RadioGroupItem } from "@/components/shared/ui/radio-group";
import { shopControlClass, siteFocusRingClass } from "@/components/site/shop/shop-styles";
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

const SEPARATOR = " · ";

export function PreferencesMenu({
  onLanguageChange,
}: {
  onLanguageChange: (next: Language) => void;
}) {
  const texts = useShopTexts().preferences;
  const language = useShopLanguage();
  const { released, currency } = useSelectedCurrency();
  const changeCurrency = useCurrencyChange();
  const languageLabelId = useId();
  const currencyLabelId = useId();
  const triggerText = [language.toUpperCase(), currency?.code].filter(Boolean).join(SEPARATOR);

  return (
    <Popover>
      <PopoverTrigger
        className={cn(
          shopControlClass,
          siteFocusRingClass,
          "inline-flex w-auto items-center gap-1 text-sm font-medium",
        )}
        aria-label={`${texts.trigger}: ${triggerText}`}
      >
        {triggerText}
        <ChevronDown aria-hidden className="size-4" />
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
              if (isSupportedLanguage(value) && value !== language) onLanguageChange(value);
            }}
          >
            {SUPPORTED_LANGUAGES.map((code) => (
              <label key={code} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
                <RadioGroupItem value={code} />
                {LANGUAGE_LABELS[code]}
              </label>
            ))}
          </RadioGroup>
        </section>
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
                {item.code} - {item.name}
              </label>
            ))}
          </RadioGroup>
          <p className="text-xs text-tinta-suave">
            {released.length > 1 ? texts.currencyHintMulti : texts.currencyHint}
          </p>
        </section>
      </PopoverContent>
    </Popover>
  );
}
