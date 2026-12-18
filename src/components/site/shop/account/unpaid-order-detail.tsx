import { Link, useNavigate } from "@tanstack/react-router";
import { CalendarClock } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { AccountShell, AccountShellWidth } from "@/components/site/shop/account/account-shell";
import { AccountState, AccountStateKind } from "@/components/site/shop/account/account-state";
import {
  ORDER_BLOCK_TITLE_CLASS,
  OrderCrumbs,
  OrderLines,
  SummaryRow,
} from "@/components/site/shop/account/order-detail-parts";
import { UnpaidBadge } from "@/components/site/shop/account/unpaid-badge";
import { useSessionExpiry } from "@/components/site/shop/account/use-session-expiry";
import { PayNowButton } from "@/components/site/shop/pay-now-button";
import { ShopLoading, ShopLoadingVariant } from "@/components/site/shop/shop-states";
import {
  shopAccountCardClass,
  shopButtonIconClass,
  shopLinkClass,
} from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { formatDateTimeIn, formatDayIn, formatMoney } from "@/lib/shared/format";
import { QueryKey } from "@/lib/shared/query-keys";
import { cn } from "@/lib/shared/utils";
import { getUnpaidOrder } from "@/lib/site/shop/account/unpaid-orders.functions";
import { UnpaidPhase } from "@/lib/site/shop/account/unpaid-orders-types";
import { isClosedPhase, showPayAction, unpaidPhaseKey } from "@/lib/site/shop/account/unpaid-view";
import { isOrderCode } from "@/lib/site/shop/order-code";

const LOAD_FAILED = "account_unpaid_order_load_failed";

const fetchOrder = async (code: string) => {
  const result = await getUnpaidOrder({ data: { code } });
  if (result.ok) return result.order;
  if ("paidCode" in result) return result.paidCode;
  if (result.notFound) return null;
  throw new Error(LOAD_FAILED);
};

export function UnpaidOrderDetail({ number }: { number: string }) {
  const lang = useShopLanguage();
  const navigate = useNavigate();
  const texts = useShopTexts();
  const copy = texts.unpaid;
  const valid = isOrderCode(number);
  const query = useQuery({
    queryKey: [QueryKey.AccountUnpaidOrder, number],
    queryFn: () => fetchOrder(number),
    enabled: valid,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  useSessionExpiry(query.isError);
  const paidCode = typeof query.data === "string" ? query.data : null;
  useEffect(() => {
    if (paidCode && paidCode !== number) {
      void navigate({
        to: "/$lang/account/orders/$number",
        params: { lang, number: paidCode },
        replace: true,
      });
    }
  }, [paidCode, number, lang, navigate]);

  if (!valid || paidCode === number || (query.isSuccess && query.data === null)) {
    return <AccountState kind={AccountStateKind.NotFound} />;
  }
  if (query.isError) {
    return <AccountState kind={AccountStateKind.Generic} onRetry={() => void query.refetch()} />;
  }
  if (!query.data) return <ShopLoading variant={ShopLoadingVariant.Orders} />;
  if (paidCode) {
    return (
      <p role="status" className="text-tinta">
        {copy.paidRedirect}
      </p>
    );
  }
  const order = query.data;
  if (typeof order === "string") return null;
  const phase = unpaidPhaseKey(order.phase);
  if (!phase) return null;
  const closed = isClosedPhase(order.phase);
  return (
    <div className="flex w-full max-w-[55rem] flex-col gap-2">
      <OrderCrumbs />
      <AccountShell
        heading={order.publicCode}
        lead={texts.account.orderDetail.placedOn(formatDayIn(order.createdAt, lang))}
        width={AccountShellWidth.App}
      >
        <section
          className={cn(
            shopAccountCardClass,
            "flex min-w-0 flex-col gap-5 sm:flex-row sm:items-center sm:justify-between",
          )}
        >
          <div aria-live="polite" className="flex min-w-0 flex-col items-start gap-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <UnpaidBadge phase={phase} />
              {order.phase === UnpaidPhase.Awaiting ? (
                <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-tinta">
                  <CalendarClock className={shopButtonIconClass} aria-hidden />
                  {copy.payUntil(formatDateTimeIn(order.expiresAt, lang))}
                </p>
              ) : null}
            </div>
            {copy.hints[phase] ? <p className="text-tinta">{copy.hints[phase]}</p> : null}
            <p className="text-sm text-tinta-suave">{copy.noNumberNote}</p>
            {order.restartRequired && showPayAction(order) ? (
              <p className="text-sm text-tinta-suave">{copy.restartHint}</p>
            ) : null}
            {closed && order.closedAt ? (
              <p className="text-sm text-tinta-suave">
                {copy.closedOn(formatDayIn(order.closedAt, lang))}
              </p>
            ) : null}
            {order.phase === UnpaidPhase.Expired || order.phase === UnpaidPhase.Failed ? (
              <Link to="/$lang/bag" params={{ lang }} className={shopLinkClass}>
                {copy.backToBag}
              </Link>
            ) : null}
          </div>
          {showPayAction(order) ? (
            <PayNowButton
              checkoutId={order.checkoutId}
              code={order.publicCode}
              restart={order.restartRequired}
              className="w-full sm:w-56 sm:shrink-0"
            />
          ) : null}
        </section>
        <section className={cn(shopAccountCardClass, "flex min-w-0 flex-col gap-4")}>
          <h2 className={ORDER_BLOCK_TITLE_CLASS}>{texts.account.orderDetail.summary}</h2>
          {order.shipToName ? (
            <p className="text-sm text-tinta-suave">{copy.shipToLine(order.shipToName)}</p>
          ) : null}
          <OrderLines order={order} />
          <dl className="flex flex-col gap-1 text-sm">
            <SummaryRow
              label={texts.account.orderDetail.subtotal}
              value={formatMoney(order.subtotalCents, order.currency)}
            />
            <SummaryRow
              label={texts.account.orderDetail.shipping}
              value={formatMoney(order.shippingCents, order.currency)}
            />
            <SummaryRow
              label={texts.account.orderDetail.total}
              value={formatMoney(order.totalCents, order.currency)}
              strong
            />
          </dl>
        </section>
      </AccountShell>
    </div>
  );
}
