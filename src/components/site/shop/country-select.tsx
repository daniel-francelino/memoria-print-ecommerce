import { Check, ChevronDown } from "lucide-react";
import { useEffect, useId, useMemo, useState, type ChangeEvent, type KeyboardEvent } from "react";
import { CountryFlag } from "@/components/shared/admin/country-flag";
import { Label } from "@/components/shared/ui/label";
import { shopControlClass, shopFieldFocusClass } from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { countryListFor, type Country } from "@/lib/shared/countries";
import { normalizeSearch, rankCountries } from "@/lib/shared/country-search";
import { cn } from "@/lib/shared/utils";

const singleOf = (items: Country[]): Country | undefined =>
  items.length === 1 ? items[0] : undefined;

const Key = {
  Down: "ArrowDown",
  Up: "ArrowUp",
  Home: "Home",
  End: "End",
  Enter: "Enter",
  Escape: "Escape",
} as const;

export function CountrySelect({
  name,
  value,
  onChange,
  marketCode,
  required,
  disabled,
  error,
}: {
  name: string;
  value: string;
  onChange: (code: string) => void;
  marketCode?: string | null | undefined;
  required?: boolean | undefined;
  disabled?: boolean | undefined;
  error?: string | undefined;
}) {
  const texts = useShopTexts().addresses;
  const language = useShopLanguage();
  const list = useMemo(() => countryListFor(language), [language]);
  const id = useId();
  const listId = `${id}-list`;
  const errorId = `${id}-error`;
  const optionId = (code: string) => `${id}-option-${code}`;

  const displayOf = (code: string) => list.find((item) => item.code === code)?.name ?? code;
  const resolve = (text: string): Country | undefined => {
    const wanted = normalizeSearch(text);
    if (wanted === "") return undefined;
    return list.find(
      (item) => normalizeSearch(item.name) === wanted || item.code.toLowerCase() === wanted,
    );
  };

  const [text, setText] = useState(() => displayOf(value));
  const [typed, setTyped] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  useEffect(() => {
    setText(list.find((item) => item.code === value)?.name ?? value);
    setTyped(false);
  }, [value, list]);

  const options = useMemo(
    () => (open ? rankCountries(list, typed ? text : "", marketCode) : []),
    [open, list, typed, text, marketCode],
  );
  const activeOption = open ? options[Math.min(active, options.length - 1)] : undefined;
  const activeCode = activeOption?.code;
  const flag = resolve(text);

  useEffect(() => {
    if (!activeCode) return;
    document.getElementById(`${id}-option-${activeCode}`)?.scrollIntoView({ block: "nearest" });
  }, [activeCode, id]);

  const close = () => {
    setOpen(false);
    setTyped(false);
  };

  const choose = (country: Country) => {
    onChange(country.code);
    setText(country.name);
    close();
  };

  const commit = () => {
    const match =
      resolve(text) ??
      (typed && normalizeSearch(text) !== ""
        ? singleOf(rankCountries(list, text, marketCode))
        : undefined);
    if (match && match.code !== value) onChange(match.code);
    setText(match ? match.name : displayOf(value));
    close();
  };

  const openList = () => {
    if (open) return;
    const ranked = rankCountries(list, "", marketCode);
    setActive(
      Math.max(
        0,
        ranked.findIndex((item) => item.code === value),
      ),
    );
    setOpen(true);
  };

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const next = event.target.value;
    const inputType = (event.nativeEvent as InputEvent).inputType;
    setText(next);
    const autofilled = inputType ? undefined : resolve(next);
    if (autofilled) {
      onChange(autofilled.code);
      setText(autofilled.name);
      close();
      return;
    }
    setTyped(true);
    setActive(0);
    setOpen(true);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    switch (event.key) {
      case Key.Down:
        event.preventDefault();
        if (!open) openList();
        else setActive(Math.min(options.length - 1, active + 1));
        break;
      case Key.Up:
        if (!open) return;
        event.preventDefault();
        setActive(Math.max(0, active - 1));
        break;
      case Key.Home:
        if (!open) return;
        event.preventDefault();
        setActive(0);
        break;
      case Key.End:
        if (!open) return;
        event.preventDefault();
        setActive(Math.max(0, options.length - 1));
        break;
      case Key.Enter:
        if (!open) return;
        event.preventDefault();
        if (activeOption) choose(activeOption);
        break;
      case Key.Escape:
        if (!open) return;
        event.preventDefault();
        event.stopPropagation();
        setText(displayOf(value));
        close();
        break;
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>
        {texts.fields.country}
        {required ? (
          <span aria-hidden className="ml-0.5 text-terracota-escura">
            *
          </span>
        ) : null}
      </Label>
      <div className="relative">
        {flag ? (
          <CountryFlag
            code={flag.code}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
          />
        ) : null}
        <input
          id={id}
          name={name}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={open && options.length > 0 ? listId : undefined}
          aria-activedescendant={activeCode ? optionId(activeCode) : undefined}
          aria-required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          required={required}
          disabled={disabled}
          value={text}
          placeholder={texts.fields.countryPlaceholder}
          autoComplete="country"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="done"
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onClick={openList}
          onBlur={commit}
          className={cn(
            shopControlClass,
            shopFieldFocusClass,
            "min-h-11 pr-10 placeholder:text-tinta-suave disabled:cursor-not-allowed disabled:opacity-60",
            flag ? "pl-11" : null,
          )}
        />
        <ChevronDown
          className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-tinta-suave"
          aria-hidden
        />
        {open && options.length > 0 ? (
          <ul
            id={listId}
            role="listbox"
            onMouseDown={(event) => event.preventDefault()}
            aria-label={texts.fields.country}
            className="absolute left-0 top-full z-50 mt-1 max-h-[40vh] w-full overflow-y-auto rounded-md border border-borda bg-areia-clara py-1 shadow-md"
          >
            {options.map((country) => {
              const selected = country.code === value;
              const highlighted = country.code === activeCode;
              return (
                <li
                  key={country.code}
                  id={optionId(country.code)}
                  role="option"
                  aria-selected={selected}
                  onClick={() => choose(country)}
                  onMouseMove={() => {
                    const index = options.indexOf(country);
                    if (index !== active) setActive(index);
                  }}
                  className={cn(
                    "flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 text-base text-tinta",
                    highlighted ? "bg-areia-escura" : null,
                  )}
                >
                  <CountryFlag code={country.code} />
                  <span className="flex-1">{country.name}</span>
                  {selected ? <Check className="size-4 shrink-0" aria-hidden /> : null}
                </li>
              );
            })}
          </ul>
        ) : null}
        <div role="status" aria-live="polite">
          {open && options.length === 0 ? (
            <p className="absolute left-0 top-full z-50 mt-1 w-full rounded-md border border-borda bg-areia-clara px-3 py-3 text-sm text-tinta-suave shadow-md">
              {texts.fields.countryEmpty}
            </p>
          ) : null}
        </div>
      </div>
      {error ? (
        <p id={errorId} className="text-sm text-terracota-escura">
          {error}
        </p>
      ) : null}
    </div>
  );
}
