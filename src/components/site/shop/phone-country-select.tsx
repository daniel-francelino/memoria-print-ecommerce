import { Check, ChevronDown } from "lucide-react";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
} from "react";
import type { CountryCode } from "libphonenumber-js/min";
import { CountryFlag } from "@/components/shared/admin/country-flag";
import { shopControlClass, shopFieldFocusClass } from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { countryListFor } from "@/lib/shared/countries";
import { rankDialCountries } from "@/lib/shared/country-search";
import { phoneCountries } from "@/lib/shared/phone";
import { cn } from "@/lib/shared/utils";

const Key = {
  Down: "ArrowDown",
  Up: "ArrowUp",
  Home: "Home",
  End: "End",
  Enter: "Enter",
  Escape: "Escape",
} as const;

export function PhoneCountrySelect({
  label,
  value,
  onChange,
  onBlur,
  disabled,
}: {
  label: string;
  value: CountryCode;
  onChange: (code: CountryCode) => void;
  onBlur?: (() => void) | undefined;
  disabled?: boolean | undefined;
}) {
  const texts = useShopTexts().addresses.fields;
  const language = useShopLanguage();
  const id = useId();
  const listId = `${id}-list`;
  const optionId = (code: string) => `${id}-option-${code}`;
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const list = useMemo(() => {
    const dials = new Map(phoneCountries().map((item) => [item.code, item.dial]));
    return countryListFor(language).flatMap((item) => {
      const dial = dials.get(item.code);
      return dial ? [{ ...item, dial }] : [];
    });
  }, [language]);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  const options = useMemo(
    () => (open ? rankDialCountries(list, query, value) : []),
    [open, list, query, value],
  );
  const activeOption = options[Math.min(active, options.length - 1)];
  const activeCode = activeOption?.code;
  const current = list.find((item) => item.code === value);

  useEffect(() => {
    if (open) searchRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!activeCode) return;
    document.getElementById(`${id}-option-${activeCode}`)?.scrollIntoView({ block: "nearest" });
  }, [activeCode, id]);

  const close = (restoreFocus: boolean) => {
    setOpen(false);
    setQuery("");
    if (restoreFocus) triggerRef.current?.focus();
  };

  const toggle = () => {
    if (open) {
      close(false);
      return;
    }
    setQuery("");
    setActive(
      Math.max(
        0,
        rankDialCountries(list, "", value).findIndex((item) => item.code === value),
      ),
    );
    setOpen(true);
  };

  const choose = (code: string) => {
    onChange(code as CountryCode);
    close(true);
  };

  const handleFocusOut = (event: FocusEvent<HTMLDivElement>) => {
    if (rootRef.current?.contains(event.relatedTarget as Node | null)) return;
    if (open) close(false);
    onBlur?.();
  };

  const handleTriggerKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === Key.Down && !open) {
      event.preventDefault();
      toggle();
    }
  };

  const handleSearchKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    switch (event.key) {
      case Key.Down:
        event.preventDefault();
        setActive(Math.min(options.length - 1, active + 1));
        break;
      case Key.Up:
        event.preventDefault();
        setActive(Math.max(0, active - 1));
        break;
      case Key.Home:
        event.preventDefault();
        setActive(0);
        break;
      case Key.End:
        event.preventDefault();
        setActive(Math.max(0, options.length - 1));
        break;
      case Key.Enter:
        event.preventDefault();
        if (activeOption) choose(activeOption.code);
        break;
      case Key.Escape:
        event.preventDefault();
        event.stopPropagation();
        close(true);
        break;
    }
  };

  return (
    <div
      ref={rootRef}
      onBlur={handleFocusOut}
      className="relative w-28 shrink-0 has-[:disabled]:opacity-60"
    >
      <button
        ref={triggerRef}
        type="button"
        aria-label={`${label}: ${current ? `${current.name} ${current.dial}` : value}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        disabled={disabled}
        onClick={toggle}
        onKeyDown={handleTriggerKey}
        className={cn(
          shopControlClass,
          shopFieldFocusClass,
          "flex min-h-11 w-full items-center gap-2 px-3 disabled:cursor-not-allowed",
        )}
      >
        <CountryFlag code={value} />
        <span className="min-w-0 flex-1 truncate text-left">{current?.dial ?? value}</span>
        <ChevronDown className="size-4 shrink-0 text-tinta-suave" aria-hidden />
      </button>
      {open ? (
        <div className="absolute left-0 top-full z-50 mt-1 w-72 max-w-[calc(100vw-3rem)] rounded-md border border-borda bg-areia-clara shadow-md">
          <input
            ref={searchRef}
            type="text"
            role="combobox"
            aria-label={label}
            aria-autocomplete="list"
            aria-expanded
            aria-controls={listId}
            aria-activedescendant={activeCode ? optionId(activeCode) : undefined}
            value={query}
            placeholder={texts.countryPlaceholder}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={handleSearchKey}
            className={cn(
              shopControlClass,
              shopFieldFocusClass,
              "min-h-11 w-full rounded-b-none border-0 border-b border-borda placeholder:text-tinta-suave",
            )}
          />
          <ul
            id={listId}
            role="listbox"
            aria-label={label}
            onMouseDown={(event) => event.preventDefault()}
            className="max-h-[40vh] overflow-y-auto py-1"
          >
            {options.map((country) => {
              const selected = country.code === value;
              return (
                <li
                  key={country.code}
                  id={optionId(country.code)}
                  role="option"
                  aria-selected={selected}
                  onClick={() => choose(country.code)}
                  onMouseMove={() => {
                    const index = options.indexOf(country);
                    if (index !== active) setActive(index);
                  }}
                  className={cn(
                    "flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 text-base text-tinta",
                    country.code === activeCode ? "bg-areia-escura" : null,
                  )}
                >
                  <CountryFlag code={country.code} />
                  <span className="min-w-0 flex-1">{country.name}</span>
                  <span className="shrink-0 text-tinta-suave">{country.dial}</span>
                  {selected ? <Check className="size-4 shrink-0" aria-hidden /> : null}
                </li>
              );
            })}
          </ul>
          <div role="status" aria-live="polite">
            {options.length === 0 ? (
              <p className="px-3 py-3 text-sm text-tinta-suave">{texts.countryEmpty}</p>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
