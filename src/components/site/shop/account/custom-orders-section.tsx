import { useQuery } from "@tanstack/react-query";
import { SupportLink } from "@/components/site/shop/support-link";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { formatDate } from "@/lib/shared/format";
import { QueryKey } from "@/lib/shared/query-keys";
import { listAccountCustomOrders } from "@/lib/site/shop/account/account-custom-orders.functions";
import type { CustomOrderSummary } from "@/lib/site/shop/account/account-custom-orders-types";
import { trackingStatusLabel } from "@/lib/site/shop/tracking-status";

const LOAD_FAILED = "account_custom_orders_load_failed";

function CustomOrderRow({ order }: { order: CustomOrderSummary }) {
  const texts = useShopTexts();
  const custom = texts.account.customOrders;
  return (
    <li className="flex flex-col gap-2 border-b border-borda py-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <span className="flex flex-col gap-1">
          <span className="font-display text-xl text-tinta">{order.number}</span>
          <span className="text-sm text-tinta-suave">
            {formatDate(order.createdAt)}
            {order.dueDate ? ` · ${custom.due(formatDate(order.dueDate))}` : ""}
          </span>
        </span>
        <span className="rounded-md border border-borda px-2 py-0.5 text-xs font-semibold text-tinta">
          {trackingStatusLabel(order.status, texts.track)}
        </span>
      </div>
      {order.awaitingApproval ? (
        <p className="text-sm font-semibold text-tinta">{custom.awaitingApproval}</p>
      ) : null}
      <p className="text-sm text-tinta-suave">
        {order.hasPortalLink ? custom.withLink : custom.withoutLink}
      </p>
      {order.hasPortalLink ? null : <SupportLink orderNumber={order.number} />}
    </li>
  );
}

export function CustomOrdersSection({ ordersEmpty }: { ordersEmpty: boolean }) {
  const custom = useShopTexts().account.customOrders;
  const query = useQuery({
    queryKey: [QueryKey.AccountCustomOrders],
    queryFn: async () => {
      const result = await listAccountCustomOrders();
      if (!result.ok) throw new Error(LOAD_FAILED);
      return result.items;
    },
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });

  if (query.isPending) return null;
  if (query.isError) return <p className="text-sm text-tinta-suave">{custom.loadError}</p>;
  if (query.data.length === 0) {
    return ordersEmpty ? <p className="text-sm text-tinta-suave">{custom.hint}</p> : null;
  }
  return (
    <section className="flex flex-col gap-2" aria-labelledby="custom-orders-heading">
      <h2 id="custom-orders-heading" className="font-display text-xl text-tinta">
        {custom.heading}
      </h2>
      <p className="text-sm text-tinta-suave">{custom.hint}</p>
      <ul aria-label={custom.listLabel} className="flex flex-col">
        {query.data.map((order) => (
          <CustomOrderRow key={order.number} order={order} />
        ))}
      </ul>
    </section>
  );
}
