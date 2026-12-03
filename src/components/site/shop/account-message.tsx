import { CircleAlert, Info } from "lucide-react";
import type { Ref } from "react";
import { cn } from "@/lib/shared/utils";

export const AccountMessageKind = { Info: "info", Error: "error" } as const;
export type AccountMessageKind = (typeof AccountMessageKind)[keyof typeof AccountMessageKind];

export function AccountMessage({
  message,
  kind = AccountMessageKind.Info,
  className,
  id,
  focusRef,
}: {
  id?: string | undefined;
  focusRef?: Ref<HTMLDivElement> | undefined;
  message: string | null | undefined;
  kind?: AccountMessageKind;
  className?: string | undefined;
}) {
  const isError = kind === AccountMessageKind.Error;
  const Icon = isError ? CircleAlert : Info;
  return (
    <div
      id={id}
      ref={focusRef}
      tabIndex={focusRef ? -1 : undefined}
      role={isError ? "alert" : "status"}
      className={cn(
        "text-sm",
        focusRef && "outline-none",
        message ? "min-h-6" : "sr-only",
        isError ? "text-terracota-escura" : "text-tinta",
        className,
      )}
    >
      {message ? (
        <p className="flex items-start gap-2">
          <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{message}</span>
        </p>
      ) : null}
    </div>
  );
}
