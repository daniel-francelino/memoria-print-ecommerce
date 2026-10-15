import { Check, ChevronDown } from "lucide-react";
import { useState, type ReactNode } from "react";

import { CountryFlag } from "@/components/shared/admin/country-flag";
import { Button } from "@/components/shared/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/shared/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/shared/ui/popover";
import { cn } from "@/lib/shared/utils";

export type CountryOption = {
  code: string;
  name: string;
  /** Shown after the name and also searched (the calling code, for phones). */
  detail?: string;
};

/**
 * A country picker you can search by typing: flag and name in a list, filtered as you type. The
 * trigger shows `triggerLabel` (what the caller wants to see of the choice) beside its flag.
 */
export function CountryCombobox({
  id,
  options,
  value,
  onChange,
  triggerLabel,
  placeholder = "Escolher país",
  clearLabel,
  disabled,
  invalid,
  className,
  ariaLabel,
}: {
  id?: string;
  options: CountryOption[];
  /** ISO code of the chosen country, or `""` for none (or for something not in the list). */
  value: string;
  onChange: (code: string) => void;
  /** What the trigger shows for the choice; the name by default. */
  triggerLabel?: ReactNode;
  placeholder?: string;
  /** With this, the list starts with an item that clears the choice. */
  clearLabel?: string;
  disabled?: boolean;
  invalid?: boolean;
  className?: string;
  ariaLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((item) => item.code === value);

  return (
    // `modal`: inside a side panel (a dialog) the page scroll is locked, and the list of a
    // popover that is not modal would not scroll with the wheel or the finger.
    <Popover modal open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label={ariaLabel}
          aria-invalid={invalid ? true : undefined}
          disabled={disabled ?? false}
          className={cn(
            "h-11 w-full justify-between gap-2 rounded-xl px-3 font-normal md:h-10",
            !selected && !triggerLabel && "text-muted-foreground",
            className,
          )}
        >
          <span className="flex min-w-0 items-center gap-2">
            {selected ? <CountryFlag code={selected.code} /> : null}
            <span className="truncate">
              {triggerLabel ?? (selected ? selected.name : placeholder)}
            </span>
          </span>
          <ChevronDown className="size-4 shrink-0 opacity-60" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 max-w-[calc(100vw-2rem)] p-0">
        <Command>
          <CommandInput placeholder="Buscar país…" />
          <CommandList className="max-h-64">
            <CommandEmpty>Nenhum país encontrado.</CommandEmpty>
            <CommandGroup>
              {clearLabel ? (
                <CommandItem
                  value="__none__"
                  onSelect={() => {
                    onChange("");
                    setOpen(false);
                  }}
                  className="text-muted-foreground"
                >
                  {clearLabel}
                </CommandItem>
              ) : null}
              {options.map((item) => (
                <CommandItem
                  key={item.code}
                  value={`${item.name} ${item.detail ?? ""} ${item.code}`}
                  onSelect={() => {
                    onChange(item.code);
                    setOpen(false);
                  }}
                >
                  <CountryFlag code={item.code} />
                  <span className="min-w-0 flex-1 truncate">{item.name}</span>
                  {item.detail ? (
                    <span className="text-muted-foreground">{item.detail}</span>
                  ) : null}
                  {item.code === value ? <Check className="size-4" aria-hidden="true" /> : null}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
