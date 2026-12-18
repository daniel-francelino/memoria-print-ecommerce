import { Link } from "@tanstack/react-router";
import { CreditCard } from "lucide-react";
import { UnpaidBadge } from "@/components/site/shop/account/unpaid-badge";
import { ImageSource } from "@/components/site/shop/image-source";
import { ProductImage } from "@/components/site/shop/product-image";
import { shopButtonContentClass, shopButtonIconClass } from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { formatDateTimeIn, formatDayIn, formatMoney } from "@/lib/shared/format";
import { siteButtonClass } from "@/lib/site/button-class";
import { UnpaidPhase, type UnpaidOrderItem } from "@/lib/site/shop/account/unpaid-orders-types";
import { isClosedPhase, showPayAction, unpaidPhaseKey } from "@/lib/site/shop/account/unpaid-view";

export function UnpaidOrderRow({ order }: { order: UnpaidOrderItem }) {
  const lang = useShopLanguage();
  const texts = useShopTexts();
  const copy = texts.unpaid;
  const orders = texts.account.orders;
  const phase = unpaidPhaseKey(order.phase);
  if (!phase) return null;
  const hidden = order.itemCount - order.items.length;
  const closed = isClosedPhase(order.phase);
  const payable = showPayAction(order);
  const detailsLabel = orders.viewDetailsFor(order.publicCode);
  return (
    <li className="overflow-hidden rounded-2xl border border-borda bg-areia-clara">
      <div className="flex flex-col gap-3 border-b border-borda bg-areia-escura px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:flex sm:flex-wrap sm:gap-x-8">
          <div className="flex min-w-0 flex-col gap-0.5">
            <dt className="text-xs font-semibold uppercase tracking-wide text-tinta-suave">
              {orders.placedOn}
            </dt>
            <dd className="text-sm text-tinta">{formatDayIn(order.createdAt, lang)}</dd>
          </div>
          <div className="flex min-w-0 flex-col gap-0.5">
            <dt className="text-xs font-semibold uppercase tracking-wide text-tinta-suave">
              {orders.total}
            </dt>
            <dd className="text-sm text-tinta">{formatMoney(order.totalCents, order.currency)}</dd>
          </div>
        </dl>
        <div className="flex min-w-0 flex-col gap-0.5 sm:items-end">
          <p className="text-xs font-semibold uppercase tracking-wide text-tinta-suave">
            {copy.codeLabel} <span className="break-all text-tinta">{order.publicCode}</span>
          </p>
          <Link
            to="/$lang/account/orders/$number"
            params={{ lang, number: order.publicCode }}
            aria-label={detailsLabel}
            className="inline-flex min-h-11 items-center text-sm font-semibold text-terracota-escura underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {orders.viewDetails}
          </Link>
        </div>
      </div>
      <div className="flex flex-col gap-4 p-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <UnpaidBadge phase={phase} />
          </div>
          {copy.hints[phase] ? (
            <p className="text-sm text-tinta-suave">{copy.hints[phase]}</p>
          ) : null}
          {order.phase === UnpaidPhase.Awaiting ? (
            <p className="text-sm text-tinta">
              {copy.payUntil(formatDateTimeIn(order.expiresAt, lang))}
            </p>
          ) : null}
          {closed && order.closedAt ? (
            <p className="text-sm text-tinta-suave">
              {copy.closedOn(formatDayIn(order.closedAt, lang))}
            </p>
          ) : null}
          <ul
            tabIndex={0}
            aria-label={texts.account.orderDetail.itemsLabel}
            className="flex gap-4 overflow-x-auto rounded-sm pb-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {order.items.map((item) => (
              <li
                key={`${item.productId}-${item.variantId}`}
                className="flex w-24 shrink-0 flex-col gap-2"
              >
                <div className="aspect-square w-24 overflow-hidden rounded-lg bg-areia-escura">
                  <ProductImage
                    image={item.image}
                    name={item.name}
                    source={ImageSource.Thumb}
                    className="size-full object-cover"
                  />
                </div>
                <p className="line-clamp-2 text-sm font-semibold text-tinta">{item.name}</p>
              </li>
            ))}
            {hidden > 0 ? (
              <li className="flex w-12 shrink-0 items-center text-sm font-semibold text-tinta-suave">
                {orders.moreItems(hidden)}
              </li>
            ) : null}
          </ul>
        </div>
        {payable ? (
          <div className="flex flex-col gap-2 lg:w-56 lg:shrink-0">
            <Link
              to="/$lang/account/orders/$number"
              params={{ lang, number: order.publicCode }}
              aria-label={order.restartRequired ? undefined : copy.payNowFor(order.publicCode)}
              className={siteButtonClass("md", `${shopButtonContentClass} w-full`)}
            >
              <CreditCard className={shopButtonIconClass} aria-hidden />
              {order.restartRequired ? copy.restart : copy.payNow}
            </Link>
          </div>
        ) : null}
      </div>
    </li>
  );
}
