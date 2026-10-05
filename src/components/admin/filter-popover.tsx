import { Check, ListFilter } from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export type FilterGroup = {
  id: string;
  label: string;
  value: string;
  /** The value that means "no filter" (usually "all"). */
  defaultValue: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
};

/**
 * One "Filtros" button that opens a panel with every filter of the list, instead of a row of selects.
 * It shows how many filters are on, and lets the user clear them all at once.
 */
export function FilterPopover({
  groups,
  children,
  extraActive = 0,
  onClear,
}: {
  groups: FilterGroup[];
  /** Filters that are not a list of options (for example a date range). */
  children?: ReactNode;
  /** How many of the filters in `children` are on. */
  extraActive?: number;
  /** Clears the filters in `children`. */
  onClear?: () => void;
}) {
  const active = groups.filter((group) => group.value !== group.defaultValue).length + extraActive;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" className="w-full justify-center sm:w-auto">
          <ListFilter aria-hidden="true" />
          Filtros
          {active > 0 ? (
            <Badge
              variant="secondary"
              className="ml-1 px-1.5"
              aria-label={`${active} filtros ativos`}
            >
              {active}
            </Badge>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 max-w-[calc(100vw-2rem)] space-y-4 p-0">
        <div className="max-h-[70vh] space-y-4 overflow-y-auto p-4">
          {groups.map((group) => (
            <fieldset key={group.id} className="space-y-1.5">
              <legend className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {group.label}
              </legend>
              <div
                role="radiogroup"
                aria-label={group.label}
                className="max-h-44 space-y-0.5 overflow-y-auto"
              >
                {group.options.map((option) => {
                  const selected = option.value === group.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => group.onChange(option.value)}
                      className={cn(
                        "flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        selected ? "bg-accent font-medium text-foreground" : "text-foreground",
                      )}
                    >
                      <span className="truncate">{option.label}</span>
                      {selected ? <Check className="size-4 shrink-0" aria-hidden="true" /> : null}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ))}
          {children}
        </div>
        <div className="flex items-center justify-between border-t border-border px-4 py-3">
          <span className="text-xs text-muted-foreground">
            {active === 0
              ? "Sem filtros"
              : active === 1
                ? "1 filtro ativo"
                : `${active} filtros ativos`}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={active === 0}
            onClick={() => {
              for (const group of groups) {
                if (group.value !== group.defaultValue) group.onChange(group.defaultValue);
              }
              onClear?.();
            }}
          >
            Limpar filtros
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
