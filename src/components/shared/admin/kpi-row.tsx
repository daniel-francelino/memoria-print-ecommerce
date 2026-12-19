import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export function KpiRow({ children }: { children: ReactNode }) {
  return <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">{children}</dl>;
}

export function KpiItem({
  label,
  value,
  hint,
  icon: Icon,
}: {
  label: string;
  value: string;
  hint?: string;
  icon?: LucideIcon;
}) {
  return (
    <div className="min-w-0">
      <dt
        className={
          Icon ? "flex items-center gap-1.5 text-xs text-foreground" : "text-xs text-foreground"
        }
      >
        {Icon ? (
          <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        ) : null}
        {label}
      </dt>
      <dd className="text-2xl font-semibold">{value}</dd>
      {hint ? <dd className="text-xs text-muted-foreground">{hint}</dd> : null}
    </div>
  );
}
