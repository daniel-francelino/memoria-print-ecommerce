import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { CreditCard } from "lucide-react";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { BusySpinner } from "@/components/site/shop/busy-spinner";
import {
  shopButtonContentClass,
  shopButtonIconClass,
  shopLinkClass,
} from "@/components/site/shop/shop-styles";
import { useBusyFocusReturn } from "@/components/site/shop/use-busy-focus-return";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { thanksPath } from "@/lib/shared/content/store-paths";
import { siteButtonClass } from "@/lib/site/button-class";
import { localisedFailure } from "@/lib/site/shop/checkout-errors";
import { resumeCheckoutPayment } from "@/lib/site/shop/checkout-resume.functions";
import { QueryKey } from "@/lib/shared/query-keys";
import { CHECKOUT_PARAM } from "@/lib/site/shop/shop-paths";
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
  const queryClient = useQueryClient();
  useBusyFocusReturn(busy);

  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      running.current = false;
      setBusy(false);
      void queryClient.invalidateQueries({ queryKey: [QueryKey.AccountUnpaidOrder] });
      void queryClient.invalidateQueries({ queryKey: [QueryKey.AccountUnpaidOrders] });
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, [queryClient]);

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
        window.location.assign(`${thanksPath(language)}?${CHECKOUT_PARAM}=${checkoutId}`);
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
    <div className={cn("flex flex-col items-stretch gap-2", className)}>
      <button
        type="button"
        disabled={busy}
        aria-busy={busy}
        aria-label={busy || restart ? undefined : copy.payNowFor(code)}
        onClick={() => void run()}
        className={siteButtonClass("lg", cn(shopButtonContentClass, "w-full"))}
      >
        {busy ? <BusySpinner /> : <CreditCard className={shopButtonIconClass} aria-hidden />}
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
