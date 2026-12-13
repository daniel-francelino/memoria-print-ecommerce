import { Link } from "@tanstack/react-router";
import { ReorderButton } from "@/components/site/shop/account/reorder-button";
import { ImageSource } from "@/components/site/shop/image-source";
import { ProductImage } from "@/components/site/shop/product-image";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { formatDayIn, formatMoney } from "@/lib/shared/format";
import type { OrderSummary } from "@/lib/site/shop/account/account-orders-types";
import { trackingStatusLabel } from "@/lib/site/shop/tracking-status";

const labelClass = "text-xs font-semibold uppercase tracking-wide text-tinta-suave";

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className={labelClass}>{label}</dt>
      <dd className="break-words text-sm text-tinta">{value}</dd>
    </div>
  );
}

export function OrderRow({ order }: { order: OrderSummary }) {
  const lang = useShopLanguage();
  const texts = useShopTexts();
  const orders = texts.account.orders;
  const hidden = order.itemCount - order.items.length;
  const detailsLabel = orders.viewDetailsFor(order.code);
  return (
    <li className="overflow-hidden rounded-2xl border border-borda bg-areia-clara">
      <div className="flex flex-col gap-3 border-b border-borda bg-areia-escura px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:flex sm:flex-wrap sm:gap-x-8">
          <Field label={orders.placedOn} value={formatDayIn(order.createdAt, lang)} />
          <Field label={orders.total} value={formatMoney(order.totalCents, order.currency)} />
          {order.shipToName ? <Field label={orders.shipTo} value={order.shipToName} /> : null}
        </dl>
        <div className="flex min-w-0 flex-col gap-0.5 sm:items-end">
          <p className={labelClass}>
            {orders.orderNumber} <span className="break-all text-tinta">{order.code}</span>
          </p>
          <Link
            to="/$lang/account/orders/$number"
            params={{ lang, number: order.code }}
            aria-label={detailsLabel}
            className="inline-flex min-h-11 items-center text-sm font-semibold text-terracota-escura underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {orders.viewDetails}
          </Link>
        </div>
      </div>
      <div className="flex flex-col gap-4 p-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex min-w-0 flex-col gap-3">
          <h3 className="font-display text-xl text-tinta">
            {trackingStatusLabel(order.status, texts.track)}
          </h3>
          <ul className="flex gap-4 overflow-x-auto pb-2">
            {order.items.map((item) => (
              <li
                key={`${item.productId}-${item.variantId}`}
                className="flex w-28 shrink-0 flex-col gap-2"
              >
                <div className="aspect-square w-28 overflow-hidden rounded-lg bg-areia-escura">
                  <ProductImage
                    image={item.image}
                    name={item.name}
                    source={ImageSource.Thumb}
                    className="size-full object-cover"
                  />
                </div>
                <p className="line-clamp-2 text-sm font-semibold text-tinta">{item.name}</p>
                {item.sizeLabel ? (
                  <p className="text-xs text-tinta-suave">{item.sizeLabel}</p>
                ) : null}
                {item.quantity > 1 ? (
                  <p className="text-xs text-tinta-suave">{orders.quantityLabel(item.quantity)}</p>
                ) : null}
              </li>
            ))}
            {hidden > 0 ? (
              <li className="flex w-12 shrink-0 items-center text-sm font-semibold text-tinta-suave">
                {orders.moreItems(hidden)}
              </li>
            ) : null}
          </ul>
        </div>
        <div className="flex flex-col gap-2 lg:w-56 lg:shrink-0">
          <Link
            to="/$lang/account/orders/$number"
            params={{ lang, number: order.code }}
            aria-label={detailsLabel}
            className="inline-flex min-h-11 w-full items-center justify-center rounded-full bg-terracota-escura px-4 py-3 text-center text-sm font-semibold text-areia-clara transition-colors hover:bg-tinta focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {orders.viewDetails}
          </Link>
          <ReorderButton number={order.code} />
        </div>
      </div>
    </li>
  );
}
