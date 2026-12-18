import { Link } from "@tanstack/react-router";
import { CircleAlert, CircleCheck, Clock, Info, type LucideIcon } from "lucide-react";
import { useUnpaidOrders } from "@/components/site/shop/account/use-unpaid-orders";
import { ClaimCta } from "@/components/site/shop/claim-cta";
import { PaymentNotice } from "@/components/site/shop/payment-notice";
import { shopLinkClass } from "@/components/site/shop/shop-styles";
import { useCheckoutReturn } from "@/components/site/shop/use-checkout-return";
import { useAccountSignedIn } from "@/components/site/shop/use-favorites";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { accountPath } from "@/lib/shared/content/store-paths";
import { ReturnView, findByCheckout } from "@/lib/site/shop/checkout-return";
import type { ThanksStateKey } from "@/lib/site/shop/shop-texts";

const STATE_ICON: Record<ThanksStateKey, LucideIcon> = {
  paid: CircleCheck,
  slow: Clock,
  review: Info,
  failed: CircleAlert,
  expired: Clock,
};

const STATE_KEY: Partial<Record<ReturnView, ThanksStateKey>> = {
  [ReturnView.Paid]: "paid",
  [ReturnView.Slow]: "slow",
  [ReturnView.Review]: "review",
  [ReturnView.Failed]: "failed",
  [ReturnView.Expired]: "expired",
};

export function CheckoutReturn({ checkoutId: requestedId }: { checkoutId: string | null }) {
  const language = useShopLanguage();
  const texts = useShopTexts();
  const copy = texts.thanks;
  const signedIn = useAccountSignedIn();
  const { view, checkoutId } = useCheckoutReturn(signedIn === true, requestedId);
  const stateKey = STATE_KEY[view];
  const needsOrder = stateKey !== undefined && view !== ReturnView.Paid;
  const orders = useUnpaidOrders(needsOrder);
  const order = needsOrder ? findByCheckout(orders.data ?? [], checkoutId) : null;

  const notice = stateKey ? copy.states[stateKey] : null;
  const orderLink = order ? (
    <Link
      to="/$lang/account/orders/$number"
      params={{ lang: language, number: order.publicCode }}
      className={shopLinkClass}
    >
      {view === ReturnView.Failed ? copy.payAgain : copy.viewOrder}
    </Link>
  ) : null;

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
      <PaymentNotice
        title={notice ? notice.heading : copy.heading}
        lead={notice ? notice.lead : copy.lead}
        note={notice ? notice.note : copy.note}
        icon={stateKey ? STATE_ICON[stateKey] : Info}
      >
        {order ? (
          <p className="text-sm text-tinta">
            <span className="select-all font-semibold">{copy.codeLine(order.publicCode)}</span>
          </p>
        ) : null}
        {view === ReturnView.Failed || view === ReturnView.Slow || view === ReturnView.Review
          ? orderLink
          : null}
        {view === ReturnView.Expired ? (
          <Link to="/$lang/bag" params={{ lang: language }} className={shopLinkClass}>
            {copy.backToBag}
          </Link>
        ) : null}
      </PaymentNotice>
      {signedIn ? (
        <div>
          <a href={accountPath(language)} className={shopLinkClass}>
            {copy.accountOrders}
          </a>
        </div>
      ) : null}
      <ClaimCta />
    </div>
  );
}
