import { useEffect, useRef } from "react";
import { CircleAlert } from "lucide-react";
import { shopSecondaryButtonClass } from "@/components/site/shop/shop-styles";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { siteButtonClass } from "@/lib/site/button-class";
import {
  ACCOUNT_ORDERS_PATH,
  ACCOUNT_SIGN_IN_PATH,
  accountHref,
} from "@/lib/site/shop/account/account-paths";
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
  const texts = useShopTexts().account.state;
  const toOrders = kind === AccountStateKind.NotFound;
  const showRetry = kind === AccountStateKind.Generic && onRetry;
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, [kind, compact]);
  const href = accountHref(toOrders ? ACCOUNT_ORDERS_PATH : ACCOUNT_SIGN_IN_PATH);
  const hrefLabel = toOrders ? texts.backToOrders : texts.backToSignIn;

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
      <a href={href} className={showRetry ? shopSecondaryButtonClass : siteButtonClass("md")}>
        {hrefLabel}
      </a>
    </section>
  );
}
