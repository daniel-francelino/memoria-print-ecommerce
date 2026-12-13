import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { AccountCard, AccountCardElement } from "@/components/site/shop/account/account-card";

export function AccountEmptyState({
  icon: Icon,
  title,
  body,
  action,
  secondary,
  headingId,
  children,
}: {
  icon: LucideIcon;
  title: string;
  body?: string | undefined;
  action: ReactNode;
  secondary?: ReactNode;
  headingId?: string | undefined;
  children?: ReactNode;
}) {
  return (
    <AccountCard as={AccountCardElement.Div} className="gap-3">
      <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:gap-5">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-areia-escura text-tinta">
          <Icon className="size-6" aria-hidden />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2
            id={headingId}
            tabIndex={headingId ? -1 : undefined}
            className="font-display text-xl text-tinta outline-none [overflow-wrap:anywhere]"
          >
            {title}
          </h2>
          {body ? <p className="max-w-prose text-sm text-tinta-suave">{body}</p> : null}
        </div>
        <div className="flex flex-col items-start gap-2 sm:items-end">{action}</div>
      </div>
      {secondary ? <div className="flex flex-wrap items-center gap-x-4">{secondary}</div> : null}
      {children}
    </AccountCard>
  );
}
