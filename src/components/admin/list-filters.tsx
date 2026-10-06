import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
 * The filters of a list, as a row of selects next to the search box. A select that is
 * filtering is highlighted, and "Limpar filtros" only shows while there is something to clear.
 */
export function ListFilters({
  groups,
  children,
  extraActive = 0,
  onClear,
}: {
  groups: FilterGroup[];
  /** Filters that are not a list of options (for example a date range), shown after the selects. */
  children?: ReactNode;
  /** How many of the filters in `children` are on. */
  extraActive?: number;
  /** Clears the filters in `children`. */
  onClear?: () => void;
}) {
  const active = groups.filter((group) => group.value !== group.defaultValue).length + extraActive;

  return (
    <>
      {groups.map((group) => (
        <Select key={group.id} value={group.value} onValueChange={group.onChange}>
          <SelectTrigger
            aria-label={group.label}
            className={cn(
              "w-full sm:w-52",
              group.value !== group.defaultValue && "border-primary bg-accent/60 font-medium",
            )}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {group.options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ))}
      {children}
      {active > 0 ? (
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            for (const group of groups) {
              if (group.value !== group.defaultValue) group.onChange(group.defaultValue);
            }
            onClear?.();
          }}
        >
          Limpar filtros
        </Button>
      ) : null}
    </>
  );
}
