import { format } from "date-fns";
import { pt } from "date-fns/locale/pt";
import { CalendarRange, X } from "lucide-react";
import { useState } from "react";
import type { DateRange } from "react-day-picker";

import { Button } from "@/components/shared/ui/button";
import { Calendar } from "@/components/shared/ui/calendar";
import { Label } from "@/components/shared/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/shared/ui/popover";
import { parseDateValue, toDateValue } from "@/lib/shared/date-value";

export type DateRangeValue = { from: string; to: string };

const show = (date: Date) => format(date, "d MMM yyyy", { locale: pt });

/** "1 out 2026 – 8 out 2026", "A partir de 1 out 2026", "Até 8 out 2026" or the placeholder. */
function describe(from: Date | undefined, to: Date | undefined) {
  if (from && to) return `${show(from)} – ${show(to)}`;
  if (from) return `A partir de ${show(from)}`;
  if (to) return `Até ${show(to)}`;
  return "Escolher período";
}

/**
 * Period in one field: a single calendar where the first click sets the start and the second the end.
 * Values are "YYYY-MM-DD" strings, empty when open-ended, like `DatePickerField`.
 */
export function DateRangePicker({
  id,
  label,
  value,
  onChange,
  error,
  hint,
  disabled = false,
}: {
  id: string;
  label: string;
  value: DateRangeValue;
  onChange: (value: DateRangeValue) => void;
  error?: string | undefined;
  hint?: string | undefined;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const from = parseDateValue(value.from);
  const to = parseDateValue(value.to);
  const selected: DateRange | undefined = from || to ? { from, to } : undefined;
  const hasValue = from !== undefined || to !== undefined;
  const month = from ?? to;

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            disabled={disabled}
            aria-invalid={error ? true : undefined}
            aria-haspopup="dialog"
            aria-expanded={open}
            className={`h-10 w-full justify-start gap-2 rounded-xl px-3 text-left font-normal ${
              hasValue ? "text-foreground" : "text-muted-foreground"
            }`}
          >
            <CalendarRange className="size-4 shrink-0 text-argila" aria-hidden="true" />
            <span className="truncate">{describe(from, to)}</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto rounded-xl p-2">
          <Calendar
            mode="range"
            locale={pt}
            selected={selected}
            {...(month ? { defaultMonth: month } : {})}
            onSelect={(range) => {
              const next = {
                from: range?.from ? toDateValue(range.from) : "",
                to: range?.to ? toDateValue(range.to) : "",
              };
              onChange(next);
              // Both ends chosen: the period is complete.
              if (range?.from && range.to && range.from.getTime() !== range.to.getTime()) {
                setOpen(false);
              }
            }}
            initialFocus
          />
          {hasValue ? (
            <div className="border-t border-border px-2 pt-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  onChange({ from: "", to: "" });
                  setOpen(false);
                }}
              >
                <X aria-hidden="true" />
                Limpar período
              </Button>
            </div>
          ) : null}
        </PopoverContent>
      </Popover>
      {error || hint ? (
        <p className={error ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
          {error ?? hint}
        </p>
      ) : null}
    </div>
  );
}
