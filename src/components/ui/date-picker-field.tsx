import { format } from "date-fns";
import { pt } from "date-fns/locale/pt";
import { CalendarDays, X } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

function parseDate(value: string): Date | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return undefined;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.getFullYear() === Number(match[1]) &&
    date.getMonth() === Number(match[2]) - 1 &&
    date.getDate() === Number(match[3])
    ? date
    : undefined;
}

function toDateValue(date: Date): string {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

export function DatePickerField({
  id,
  label,
  value,
  onChange,
  error,
  hint,
  disabled = false,
  clearable = false,
  required = false,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | undefined;
  hint?: string | undefined;
  disabled?: boolean;
  clearable?: boolean;
  required?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const selected = parseDate(value);

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>
        {label}
        {required ? (
          <span aria-hidden="true" className="ml-1 text-destructive">
            *
          </span>
        ) : null}
      </Label>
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
              selected ? "text-foreground" : "text-muted-foreground"
            }`}
          >
            <CalendarDays className="size-4 text-argila" aria-hidden="true" />
            <span>
              {selected
                ? format(selected, "d 'de' MMMM 'de' yyyy", { locale: pt })
                : "Escolher data"}
            </span>
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto rounded-xl p-2">
          <Calendar
            mode="single"
            locale={pt}
            selected={selected}
            onSelect={(date) => {
              if (date) onChange(toDateValue(date));
              else if (clearable) onChange("");
              if (date || clearable) setOpen(false);
            }}
            initialFocus
          />
          {clearable && selected ? (
            <div className="border-t border-border px-2 pt-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  onChange("");
                  setOpen(false);
                }}
              >
                <X aria-hidden="true" />
                Limpar data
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
