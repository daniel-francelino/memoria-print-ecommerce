import { Search } from "lucide-react";
import { useId } from "react";
import { Input } from "@/components/shared/ui/input";

export function SearchField({
  value,
  onChange,
  label,
  placeholder,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder: string;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={className ? `relative ${className}` : "relative"}>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Search
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        id={id}
        type="search"
        value={value}
        placeholder={placeholder}
        className="h-11 rounded-xl border-border bg-card pl-9"
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}
