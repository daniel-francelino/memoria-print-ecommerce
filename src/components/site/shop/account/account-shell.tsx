import { useMatches } from "@tanstack/react-router";
import { useEffect, useRef, type ReactNode } from "react";
import { AccountNav } from "@/components/site/shop/account/account-nav";
import { AccountCard, AccountCardElement } from "@/components/site/shop/account/account-card";
import { cn } from "@/lib/shared/utils";
import { AccountChrome, accountChromeOf } from "@/lib/site/shop/account/account-chrome";

export const AccountShellWidth = { Auth: "auth", App: "app" } as const;
export type AccountShellWidth = (typeof AccountShellWidth)[keyof typeof AccountShellWidth];

const widthClass: Record<AccountShellWidth, string> = {
  [AccountShellWidth.Auth]: "mx-auto max-w-md",
  [AccountShellWidth.App]: "max-w-[55rem]",
};

const WRAP_CLASS = "break-words [overflow-wrap:anywhere]";

export function AccountShell({
  heading,
  lead,
  leadClassName,
  width = AccountShellWidth.Auth,
  children,
}: {
  heading: string;
  lead?: string | undefined;
  leadClassName?: string | undefined;
  width?: AccountShellWidth;
  children: ReactNode;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const centered = width === AccountShellWidth.Auth;
  const chrome = accountChromeOf(useMatches());
  const showNav = !centered && chrome === AccountChrome.Full;

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, [heading]);

  return (
    <div className={cn("flex w-full flex-col gap-6", widthClass[width])}>
      <header className={cn("flex flex-col gap-2", centered && "text-center")}>
        <h1
          ref={headingRef}
          tabIndex={-1}
          className={cn(
            "font-display text-3xl text-tinta focus-visible:outline-none sm:text-4xl",
            WRAP_CLASS,
          )}
        >
          {heading}
        </h1>
        {lead ? <p className={cn("text-tinta-suave", WRAP_CLASS, leadClassName)}>{lead}</p> : null}
      </header>
      {showNav ? (
        <div className="lg:hidden">
          <AccountNav />
        </div>
      ) : null}
      {centered ? (
        <AccountCard as={AccountCardElement.Div} className="gap-6">
          {children}
        </AccountCard>
      ) : (
        children
      )}
    </div>
  );
}
