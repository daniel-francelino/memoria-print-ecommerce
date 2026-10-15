import { Input } from "@/components/shared/ui/input";
import { Label } from "@/components/shared/ui/label";
import { cn } from "@/lib/shared/utils";

/** The brand colours, offered as one-click suggestions. */
const BRAND_COLORS = [
  { name: "Terracota", hex: "#D9412E" },
  { name: "Azul", hex: "#3E6FB6" },
  { name: "Verde cacto", hex: "#587A3C" },
  { name: "Amarelo", hex: "#E8A323" },
  { name: "Argila", hex: "#B56D2A" },
  { name: "Areia", hex: "#F5EFE7" },
];

const HEX = /^#[0-9a-fA-F]{6}$/;

/**
 * Colour input: a native colour picker, the hex code (typed or pasted) and the brand colours
 * as shortcuts. The value is `""` or `#RRGGBB`.
 */
export function ColorField({
  id,
  label,
  hint,
  error,
  value,
  onChange,
  disabled,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string | undefined;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const valid = HEX.test(value);

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex items-center gap-2">
        <span
          className={cn(
            "relative size-10 shrink-0 overflow-hidden rounded-md border border-border",
            !valid && "bg-muted",
            disabled && "opacity-60",
          )}
          style={valid ? { backgroundColor: value } : undefined}
        >
          <input
            type="color"
            aria-label={`${label}: escolher no seletor`}
            value={valid ? value.toLowerCase() : "#d9412e"}
            disabled={disabled}
            onChange={(event) => onChange(event.target.value.toUpperCase())}
            className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
          />
        </span>
        <Input
          id={id}
          name={id}
          value={value}
          disabled={disabled}
          maxLength={7}
          placeholder="#D9412E"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
          className="h-10 font-mono uppercase"
          onChange={(event) => {
            const typed = event.target.value.trim();
            onChange(typed !== "" && !typed.startsWith("#") ? `#${typed}` : typed);
          }}
        />
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Cores da marca">
        {BRAND_COLORS.map((color) => (
          <button
            key={color.hex}
            type="button"
            title={`${color.name} ${color.hex}`}
            aria-label={`${color.name} ${color.hex}`}
            aria-pressed={value.toUpperCase() === color.hex}
            disabled={disabled}
            onClick={() => onChange(color.hex)}
            style={{ backgroundColor: color.hex }}
            className={cn(
              "size-6 rounded-full border border-border transition-transform hover:scale-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60",
              value.toUpperCase() === color.hex && "ring-2 ring-foreground ring-offset-1",
            )}
          />
        ))}
        {value ? (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange("")}
            className="ml-1 text-xs text-muted-foreground underline-offset-2 hover:underline"
          >
            Limpar
          </button>
        ) : null}
      </div>
      {error ? (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
