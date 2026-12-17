import { useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { BusySpinner } from "@/components/site/shop/busy-spinner";
import { shopButtonContentClass, shopLinkClass } from "@/components/site/shop/shop-styles";
import { useBusyFocusReturn } from "@/components/site/shop/use-busy-focus-return";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { thanksPath } from "@/lib/shared/content/store-paths";
import { siteButtonClass } from "@/lib/site/button-class";
import { localisedFailure } from "@/lib/site/shop/checkout-errors";
import { resumeCheckoutPayment } from "@/lib/site/shop/checkout-resume.functions";
import { PayTargetKind, payTargetOf } from "@/lib/site/shop/pay-redirect";
import { cn } from "@/lib/shared/utils";

export function PayNowButton({
  checkoutId,
  code,
  restart = false,
  className,
}: {
  checkoutId: string;
  code: string;
  restart?: boolean;
  className?: string;
}) {
  const language = useShopLanguage();
  const texts = useShopTexts();
  const copy = texts.unpaid;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [restartNeeded, setRestartNeeded] = useState(false);
  const running = useRef(false);
  useBusyFocusReturn(busy);

  const run = async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setMessage(null);
    try {
      const outcome = await resumeCheckoutPayment({ data: { checkoutId, language } });
      const target = payTargetOf(outcome);
      if (target.kind === PayTargetKind.Redirect) {
        window.location.assign(target.url);
        return;
      }
      if (target.kind === PayTargetKind.Thanks) {
        window.location.assign(thanksPath(language));
        return;
      }
      if (target.kind === PayTargetKind.Restart) {
        setRestartNeeded(true);
        setMessage(copy.restartNeeded);
      } else {
        setMessage(localisedFailure(target.outcome, texts.errors));
      }
    } catch {
      setMessage(copy.payError);
    }
    running.current = false;
    setBusy(false);
  };

  return (
    <div className={cn("flex flex-col items-stretch gap-2 sm:items-start", className)}>
      <button
        type="button"
        disabled={busy}
        aria-busy={busy}
        aria-label={busy || restart ? undefined : copy.payNowFor(code)}
        onClick={() => void run()}
        className={siteButtonClass("lg", cn(shopButtonContentClass, "w-full sm:w-auto"))}
      >
        {busy ? <BusySpinner /> : null}
        {busy ? copy.paying : restart ? copy.restart : copy.payNow}
      </button>
      <AccountMessage message={message} kind={AccountMessageKind.Error} />
      {restartNeeded ? (
        <Link to="/$lang/bag" params={{ lang: language }} className={shopLinkClass}>
          {copy.backToBag}
        </Link>
      ) : null}
    </div>
  );
}
