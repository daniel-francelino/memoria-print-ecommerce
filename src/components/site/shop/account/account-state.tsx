import { Link } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { CircleAlert } from "lucide-react";
import { shopSecondaryButtonClass } from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { siteButtonClass } from "@/lib/site/button-class";
import type { AccountStateKey } from "@/lib/site/shop/shop-texts";

export const AccountStateKind = {
  Expired: "expired",
  Locked: "locked",
  RateLimited: "rateLimited",
  Generic: "generic",
  NotFound: "notFound",
} as const satisfies Record<string, AccountStateKey>;
export type AccountStateKind = (typeof AccountStateKind)[keyof typeof AccountStateKind];

export function AccountState({
  kind,
  onRetry,
  compact = false,
}: {
  kind: AccountStateKind;
  onRetry?: (() => void) | undefined;
  compact?: boolean;
}) {
  const lang = useShopLanguage();
  const texts = useShopTexts().account.state;
  const toOrders = kind === AccountStateKind.NotFound;
  const showRetry = kind === AccountStateKind.Generic && onRetry;
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, [kind, compact]);
  const linkClass = showRetry ? shopSecondaryButtonClass : siteButtonClass("md");

  return (
    <section role={compact ? "alert" : undefined} className="flex flex-col items-start gap-4">
      <div className="flex flex-col gap-2">
        {compact ? (
          <p className="flex items-start gap-2 text-terracota-escura">
            <CircleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
            <span>{texts.body[kind]}</span>
          </p>
        ) : (
          <>
            <h1
              ref={headingRef}
              tabIndex={-1}
              className="font-display text-3xl text-tinta focus-visible:outline-none"
            >
              {texts.title[kind]}
            </h1>
            <p className="text-tinta-suave">{texts.body[kind]}</p>
          </>
        )}
      </div>
      {showRetry ? (
        <button type="button" onClick={onRetry} className={siteButtonClass("md")}>
          {texts.retry}
        </button>
      ) : null}
      {toOrders ? (
        <Link to="/$lang/account" params={{ lang }} className={linkClass}>
          {texts.backToOrders}
        </Link>
      ) : (
        <Link to="/$lang/account/sign-in" params={{ lang }} className={linkClass}>
          {texts.backToSignIn}
        </Link>
      )}
    </section>
  );
}
