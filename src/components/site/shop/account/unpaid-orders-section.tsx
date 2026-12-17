import { UnpaidOrderRow } from "@/components/site/shop/account/unpaid-order-row";
import type { useUnpaidOrders } from "@/components/site/shop/account/use-unpaid-orders";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";

export function UnpaidOrdersSection({ query }: { query: ReturnType<typeof useUnpaidOrders> }) {
  const copy = useShopTexts().unpaid;
  const items = query.data ?? [];
  if (items.length === 0) return null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-display text-2xl text-tinta">{copy.sectionHeading}</h2>
      <ul aria-label={copy.listLabel} className="flex flex-col gap-4">
        {items.map((order) => (
          <UnpaidOrderRow key={order.checkoutId} order={order} />
        ))}
      </ul>
    </section>
  );
}
