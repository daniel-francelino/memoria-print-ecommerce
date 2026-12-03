import { Link } from "@tanstack/react-router";
import { ReorderButton } from "@/components/site/shop/account/reorder-button";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { formatDate, formatMoney } from "@/lib/shared/format";
import { trackingStatusLabel } from "@/lib/site/shop/tracking-status";
import type { OrderSummary } from "@/lib/site/shop/account/account-orders-types";

export function OrderRow({ order }: { order: OrderSummary }) {
  const texts = useShopTexts();
  return (
    <li className="border-b border-borda">
      <Link
        to="/account/orders/$number"
        params={{ number: order.number }}
        className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="flex flex-col gap-1">
          <span className="font-display text-xl text-tinta">{order.number}</span>
          <span className="text-sm text-tinta-suave">
            {formatDate(order.createdAt)} · {texts.account.orders.items(order.itemCount)}
          </span>
        </span>
        <span className="flex flex-col items-end gap-1">
          <span className="rounded-md border border-borda px-2 py-0.5 text-xs font-semibold text-tinta">
            {trackingStatusLabel(order.status, texts.track)}
          </span>
          <span className="text-tinta">{formatMoney(order.totalCents, order.currency)}</span>
        </span>
      </Link>
      <div className="pb-4">
        <ReorderButton number={order.number} showNote={false} />
      </div>
    </li>
  );
}
