import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AccountShell, AccountShellWidth } from "@/components/site/shop/account/account-shell";
import { AccountState, AccountStateKind } from "@/components/site/shop/account/account-state";
import { useSessionExpiry } from "@/components/site/shop/account/use-session-expiry";
import { ShopLoading, ShopLoadingVariant } from "@/components/site/shop/shop-states";
import { OrderCancel } from "@/components/site/shop/account/order-cancel";
import { OrderInvoices } from "@/components/site/shop/account/order-invoices";
import { OrderPdfDownload } from "@/components/site/shop/account/order-pdf-download";
import { OrderReceipt } from "@/components/site/shop/account/order-receipt";
import { ReorderButton } from "@/components/site/shop/account/reorder-button";
import {
  ORDER_BLOCK_TITLE_CLASS,
  OrderCrumbs,
  OrderLines,
  SummaryRow,
} from "@/components/site/shop/account/order-detail-parts";
import { UnpaidOrderDetail } from "@/components/site/shop/account/unpaid-order-detail";
import { OrderTimeline } from "@/components/site/shop/order-timeline";
import { shopAccountCardClass, shopCompactButtonClass } from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { formatDate, formatMoney } from "@/lib/shared/format";
import { cn } from "@/lib/shared/utils";
import { QueryKey } from "@/lib/shared/query-keys";
import { getAccountOrder } from "@/lib/site/shop/account/account-orders.functions";
import type { AccountOrder } from "@/lib/site/shop/account/account-orders-types";
import {
  addressLines,
  countryNameOf,
  paymentDetail,
  paymentMethodLabel,
  showTax,
} from "@/lib/site/shop/account/order-detail-view";
import { isOrderCode } from "@/lib/site/shop/order-code";
import { orderStageLabel } from "@/lib/site/shop/tracking-status";

const LOAD_FAILED = "account_order_load_failed";
const BLOCK_TITLE_CLASS = ORDER_BLOCK_TITLE_CLASS;

const lookup = async (number: string) => {
  const result = await getAccountOrder({ data: { number } });
  if (result.ok) return result.order;
  if (result.notFound) return null;
  throw new Error(LOAD_FAILED);
};

function OrderInfoCard({ order }: { order: AccountOrder }) {
  const lang = useShopLanguage();
  const texts = useShopTexts().account.orderDetail;
  const { deliveryAddress, payment } = order;
  const detail = payment ? paymentDetail(payment, texts) : null;
  return (
    <section
      aria-label={texts.summary}
      className={cn(shopAccountCardClass, "grid gap-6 md:grid-cols-3")}
    >
      <div className="flex min-w-0 flex-col gap-2">
        <h2 className={BLOCK_TITLE_CLASS}>{texts.shipTo}</h2>
        {deliveryAddress ? (
          <address className="flex flex-col text-sm not-italic text-tinta [overflow-wrap:anywhere]">
            {addressLines(deliveryAddress, countryNameOf(deliveryAddress.country, lang)).map(
              (line, index) => (
                <span key={`${index}-${line}`}>{line}</span>
              ),
            )}
          </address>
        ) : null}
      </div>
      {payment ? (
        <div className="flex min-w-0 flex-col gap-2">
          <h2 className={BLOCK_TITLE_CLASS}>{texts.payment}</h2>
          <p className="text-sm text-tinta">{paymentMethodLabel(payment.method, texts)}</p>
          {detail ? <p className="text-sm text-tinta-suave">{detail}</p> : null}
        </div>
      ) : null}
      <div className="flex min-w-0 flex-col gap-2">
        <h2 className={BLOCK_TITLE_CLASS}>{texts.summary}</h2>
        <dl className="flex flex-col gap-1 text-sm">
          <SummaryRow
            label={texts.subtotal}
            value={formatMoney(order.subtotalCents, order.currency)}
          />
          <SummaryRow
            label={texts.shipping}
            value={formatMoney(order.shippingCents, order.currency)}
          />
          {showTax(order.taxCents) ? (
            <SummaryRow label={texts.tax} value={formatMoney(order.taxCents, order.currency)} />
          ) : null}
          <SummaryRow
            label={texts.total}
            value={formatMoney(order.totalCents, order.currency)}
            strong
          />
        </dl>
      </div>
    </section>
  );
}

function OrderActions({ order }: { order: AccountOrder }) {
  const lang = useShopLanguage();
  const shopTexts = useShopTexts();
  const supportTexts = shopTexts.support;
  const texts = shopTexts.account.orderDetail;
  return (
    <aside aria-label={texts.actions} className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-start gap-2 lg:flex-col">
        <ReorderButton number={order.code} />
        <OrderPdfDownload order={order} />
        <OrderReceipt number={order.code} />
        <Link
          to="/$lang/account/support/new"
          params={{ lang }}
          search={{ order: order.code }}
          className={shopCompactButtonClass}
        >
          {supportTexts.orderHelp}
        </Link>
      </div>
      <OrderInvoices number={order.code} />
      <OrderCancel number={order.code} />
    </aside>
  );
}

export function OrderDetail({ number }: { number: string }) {
  const shopTexts = useShopTexts();
  const texts = shopTexts.account.orderDetail;
  const valid = isOrderCode(number);
  const query = useQuery({
    queryKey: [QueryKey.AccountOrder, number],
    queryFn: () => lookup(number),
    enabled: valid,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  useSessionExpiry(query.isError);

  if (valid && query.isSuccess && query.data === null) {
    return <UnpaidOrderDetail number={number} />;
  }
  if (!valid) {
    return <AccountState kind={AccountStateKind.NotFound} />;
  }
  if (query.isError) {
    return <AccountState kind={AccountStateKind.Generic} onRetry={() => void query.refetch()} />;
  }
  if (!query.data) return <ShopLoading variant={ShopLoadingVariant.Orders} />;
  const order = query.data;
  return (
    <div className="flex w-full max-w-[55rem] flex-col gap-2">
      <OrderCrumbs />
      <AccountShell
        heading={texts.title}
        lead={`${texts.placedOn(formatDate(order.createdAt))} | ${texts.orderNumber(order.code)}`}
        width={AccountShellWidth.App}
      >
        <OrderInfoCard order={order} />
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_16rem]">
          <section className={cn(shopAccountCardClass, "flex min-w-0 flex-col gap-4")}>
            <h2 className={BLOCK_TITLE_CLASS} aria-live="polite">
              {orderStageLabel(order, shopTexts.track)}
            </h2>
            <OrderTimeline status={order.status} stage={order.stage} />
            <OrderLines order={order} />
          </section>
          <OrderActions order={order} />
        </div>
      </AccountShell>
    </div>
  );
}
