import { Link } from "@tanstack/react-router";
import { Fragment } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/shared/ui/breadcrumb";
import { AccountShell, AccountShellWidth } from "@/components/site/shop/account/account-shell";
import { AccountState, AccountStateKind } from "@/components/site/shop/account/account-state";
import { useSessionExpiry } from "@/components/site/shop/account/use-session-expiry";
import { ShopLoading, ShopLoadingVariant } from "@/components/site/shop/shop-states";
import { OrderCancel } from "@/components/site/shop/account/order-cancel";
import { OrderInvoices } from "@/components/site/shop/account/order-invoices";
import { ReorderButton } from "@/components/site/shop/account/reorder-button";
import { OrderTimeline } from "@/components/site/shop/order-timeline";
import { ProductImage } from "@/components/site/shop/product-image";
import { ImageSource } from "@/components/site/shop/image-source";
import {
  shopAccountCardClass,
  shopLinkClass,
  shopMutedLinkClass,
  shopSecondaryButtonClass,
} from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { EMAIL_ADDRESS, mailtoUrl } from "@/lib/shared/contact";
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
import { supportOrderSubject } from "@/lib/site/shop/support/support-view";
import { trackingStatusLabel } from "@/lib/site/shop/tracking-status";
import { productPath, trackPath } from "@/lib/shared/content/store-paths";

const LOAD_FAILED = "account_order_load_failed";
const BLOCK_TITLE_CLASS = "font-display text-lg text-tinta";
const ROW_CLASS = "flex items-baseline justify-between gap-4";

const lookup = async (number: string) => {
  const result = await getAccountOrder({ data: { number } });
  if (result.ok) return result.order;
  if (result.notFound) return null;
  throw new Error(LOAD_FAILED);
};

function OrderCrumbs() {
  const lang = useShopLanguage();
  const texts = useShopTexts().account.orderDetail;
  const trail = [
    { label: texts.breadcrumbAccount, link: true },
    { label: texts.breadcrumbOrders, link: true },
    { label: texts.title, link: false },
  ];
  return (
    <Breadcrumb aria-label={texts.breadcrumbLabel}>
      <BreadcrumbList className="text-tinta-suave">
        {trail.map((crumb, index) => (
          <Fragment key={crumb.label}>
            {index > 0 ? <BreadcrumbSeparator /> : null}
            <BreadcrumbItem>
              {crumb.link ? (
                <BreadcrumbLink asChild>
                  <Link
                    to="/$lang/account"
                    params={{ lang }}
                    className="inline-flex min-h-11 items-center hover:text-terracota"
                  >
                    {crumb.label}
                  </Link>
                </BreadcrumbLink>
              ) : (
                <BreadcrumbPage className="text-tinta">{crumb.label}</BreadcrumbPage>
              )}
            </BreadcrumbItem>
          </Fragment>
        ))}
      </BreadcrumbList>
    </Breadcrumb>
  );
}

function SummaryRow({
  label,
  value,
  strong = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div className={cn(ROW_CLASS, strong && "border-t border-borda pt-2 font-semibold")}>
      <dt className="text-tinta-suave">{label}</dt>
      <dd className="text-right tabular-nums text-tinta">{value}</dd>
    </div>
  );
}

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

function OrderLines({ order }: { order: AccountOrder }) {
  const lang = useShopLanguage();
  const shopTexts = useShopTexts();
  const texts = shopTexts.account.orderDetail;
  return (
    <ul aria-label={texts.itemsLabel} className="flex flex-col divide-y divide-borda">
      {order.lines.map((line) => (
        <li
          key={`${line.variantId}-${line.lineCents}`}
          className="flex gap-4 py-4 first:pt-0 last:pb-0"
        >
          <div className="w-20 shrink-0 sm:w-24">
            <ProductImage image={line.image} name={line.name} source={ImageSource.Thumb} />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <a
              href={productPath(lang, line.productId)}
              className={cn(shopLinkClass, "self-start font-semibold [overflow-wrap:anywhere]")}
            >
              {line.name}
            </a>
            {line.sizeLabel ? <p className="text-sm text-tinta-suave">{line.sizeLabel}</p> : null}
            <p className="text-sm text-tinta-suave">
              {texts.unitPrice(formatMoney(line.unitCents, order.currency))} ·{" "}
              {texts.quantity(line.quantity)}
            </p>
            <p className="font-semibold tabular-nums text-tinta">
              {formatMoney(line.lineCents, order.currency)}
            </p>
            <a
              href={productPath(lang, line.productId)}
              className={cn(shopSecondaryButtonClass, "mt-1 self-start")}
            >
              {texts.viewProduct}
            </a>
          </div>
        </li>
      ))}
    </ul>
  );
}

function OrderActions({ order }: { order: AccountOrder }) {
  const lang = useShopLanguage();
  const shopTexts = useShopTexts();
  const supportTexts = shopTexts.support;
  const texts = shopTexts.account.orderDetail;
  return (
    <aside aria-label={texts.actions} className="flex min-w-0 flex-col gap-4">
      <ReorderButton number={order.code} />
      <Link
        to="/$lang/account/support/new"
        params={{ lang }}
        search={{ order: order.code }}
        className={shopSecondaryButtonClass}
      >
        {supportTexts.orderHelp}
      </Link>
      <a
        href={mailtoUrl(supportOrderSubject(supportTexts, order.code))}
        className={cn(shopMutedLinkClass, "[overflow-wrap:anywhere]")}
      >
        {supportTexts.emailFallback} {EMAIL_ADDRESS}
      </a>
      <OrderInvoices number={order.code} />
      <OrderCancel number={order.code} />
      <p className="text-sm text-tinta-suave">
        {texts.codeNote}{" "}
        <a href={trackPath(lang)} className={shopLinkClass}>
          {texts.codeNoteLink}
        </a>
      </p>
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

  if (!valid || (query.isSuccess && query.data === null)) {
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
              {trackingStatusLabel(order.status, shopTexts.track)}
            </h2>
            <OrderTimeline status={order.status} />
            <OrderLines order={order} />
          </section>
          <OrderActions order={order} />
        </div>
      </AccountShell>
    </div>
  );
}
