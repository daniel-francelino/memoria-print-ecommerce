import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/shared/utils";

export const AccountShellWidth = { Auth: "auth", App: "app" } as const;
export type AccountShellWidth = (typeof AccountShellWidth)[keyof typeof AccountShellWidth];

const widthClass: Record<AccountShellWidth, string> = {
  [AccountShellWidth.Auth]: "max-w-md",
  [AccountShellWidth.App]: "max-w-3xl",
};

export function AccountShell({
  heading,
  lead,
  width = AccountShellWidth.Auth,
  children,
}: {
  heading: string;
  lead?: string | undefined;
  width?: AccountShellWidth;
  children: ReactNode;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, [heading]);

  return (
    <div className={cn("mx-auto flex w-full flex-col gap-6", widthClass[width])}>
      <header className="flex flex-col gap-2">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="font-display text-3xl text-tinta focus-visible:outline-none"
        >
          {heading}
        </h1>
        {lead ? <p className="text-tinta-suave">{lead}</p> : null}
      </header>
      {children}
    </div>
  );
}
