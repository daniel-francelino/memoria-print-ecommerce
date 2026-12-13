import type { ComponentType, ReactNode } from "react";
import { cn } from "@/lib/shared/utils";

export function AccountSettingRow({
  icon: Icon,
  label,
  state,
  description,
  action,
  children,
}: {
  icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  label: string;
  state?: ReactNode;
  description?: string | undefined;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 border-b border-borda py-4 first:pt-0 last:border-b-0 last:pb-0">
      <div
        className={cn(
          "flex flex-col gap-3",
          action ? "sm:flex-row sm:items-center sm:justify-between sm:gap-4" : "",
        )}
      >
        <div className="flex min-w-0 items-start gap-3">
          <Icon className="mt-0.5 size-5 shrink-0 text-tinta-suave" aria-hidden />
          <div className="flex min-w-0 flex-col">
            <span className="text-tinta [overflow-wrap:anywhere]">{label}</span>
            {state ? (
              <span className="text-sm text-tinta-suave [overflow-wrap:anywhere]">{state}</span>
            ) : null}
            {description ? (
              <p className="max-w-prose pt-1 text-sm text-tinta-suave">{description}</p>
            ) : null}
          </div>
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
      {children}
    </div>
  );
}
