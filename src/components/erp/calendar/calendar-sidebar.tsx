import { pt } from "date-fns/locale/pt";
import { Plus } from "lucide-react";
import { useEffect, useState } from "react";

import { filterGroups, type FilterGroup } from "@/components/erp/calendar/event-kinds";
import { Button } from "@/components/shared/ui/button";
import { Calendar } from "@/components/shared/ui/calendar";
import { Checkbox } from "@/components/shared/ui/checkbox";

const toDate = (value: string) => {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year as number, (month as number) - 1, day as number);
};
const toValue = (date: Date) =>
  [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");

/** The "calendars" of Google Calendar: what to show, each with its colour. */
export function CalendarFilters({
  active,
  hideDone,
  onToggle,
  onHideDone,
}: {
  active: Set<FilterGroup>;
  hideDone: boolean;
  onToggle: (group: FilterGroup) => void;
  onHideDone: (hide: boolean) => void;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-sm font-medium text-foreground">Mostrar</legend>
      {filterGroups.map((group) => (
        <label
          key={group.value}
          className="flex cursor-pointer items-center gap-2 text-sm text-foreground"
        >
          <Checkbox
            checked={active.has(group.value)}
            onCheckedChange={() => onToggle(group.value)}
            className="border-transparent"
          />
          <span className={`size-3 rounded-sm ${group.dot}`} aria-hidden="true" />
          {group.label}
        </label>
      ))}
      <label className="flex cursor-pointer items-center gap-2 border-t border-border pt-2 text-sm text-foreground">
        <Checkbox checked={hideDone} onCheckedChange={(checked) => onHideDone(checked === true)} />
        Esconder concluídos
      </label>
    </fieldset>
  );
}

/**
 * The side column: the "Create" button, a small month to jump to any day, and the filters. On
 * narrow screens it is left out and the same filters sit in a menu.
 */
export function CalendarSidebar({
  anchor,
  onSelect,
  onCreate,
  filters,
}: {
  anchor: string;
  onSelect: (day: string) => void;
  onCreate?: (() => void) | undefined;
  filters: React.ComponentProps<typeof CalendarFilters>;
}) {
  const [month, setMonth] = useState<Date>(() => toDate(anchor));
  // The small month follows the big one when it moves to another month.
  useEffect(() => setMonth(toDate(anchor)), [anchor]);

  return (
    <aside aria-label="Navegação do calendário" className="hidden w-64 shrink-0 space-y-5 lg:block">
      {onCreate ? (
        <Button
          type="button"
          size="lg"
          className="h-12 gap-2 rounded-2xl px-5 shadow-sm"
          onClick={onCreate}
        >
          <Plus aria-hidden="true" />
          Criar
        </Button>
      ) : null}

      <Calendar
        mode="single"
        locale={pt}
        weekStartsOn={1}
        month={month}
        onMonthChange={setMonth}
        selected={toDate(anchor)}
        onSelect={(date) => {
          if (!date) return;
          setMonth(date);
          onSelect(toValue(date));
        }}
        className="-mx-3 p-0"
      />

      <CalendarFilters {...filters} />
    </aside>
  );
}
