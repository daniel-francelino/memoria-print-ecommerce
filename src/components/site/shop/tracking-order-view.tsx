import { OrderTimeline } from "@/components/site/shop/order-timeline";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { formatMoney } from "@/lib/shared/format";
import { isTrackingStatus, trackingStatusLabel } from "@/lib/site/shop/tracking-status";
import type { TrackingOrder } from "@/lib/site/shop/tracking-types";

export function TrackingOrderView({
  order,
  showNumber = true,
}: {
  order: TrackingOrder;
  showNumber?: boolean;
}) {
  const texts = useShopTexts().track;
  return (
    <section aria-live="polite" className="flex flex-col gap-2">
      {showNumber ? <h2 className="font-display text-xl text-tinta">{order.code}</h2> : null}
      {isTrackingStatus(order.status) ? null : (
        <p className="text-tinta">
          {texts.status}: {trackingStatusLabel(order.status, texts)}
        </p>
      )}
      <OrderTimeline status={order.status} stage={order.stage} />
      <ul className="text-sm text-tinta-suave">
        {order.lines.map((line) => (
          <li key={`${line.name}-${line.quantity}-${line.lineCents}`}>
            {line.quantity} × {line.name}
          </li>
        ))}
      </ul>
      <p className="text-tinta">
        {texts.total}: {formatMoney(order.totalCents, order.currency)}
      </p>
    </section>
  );
}
