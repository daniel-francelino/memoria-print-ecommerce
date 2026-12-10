import type { UseQueryResult } from "@tanstack/react-query";
import {
  AccountCard,
  AccountCardElement,
  AccountCardTone,
} from "@/components/site/shop/account/account-card";
import { ShopError } from "@/components/site/shop/shop-states";
import { shopSkeletonClass } from "@/components/site/shop/shop-styles";
import { SupportLink } from "@/components/site/shop/support-link";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { formatDate } from "@/lib/shared/format";
import { cn } from "@/lib/shared/utils";
import type { CustomOrderSummary } from "@/lib/site/shop/account/account-custom-orders-types";
import { trackingStatusLabel } from "@/lib/site/shop/tracking-status";

function CustomOrderRow({ order }: { order: CustomOrderSummary }) {
  const texts = useShopTexts();
  const custom = texts.account.customOrders;
  return (
    <li className="flex flex-col gap-2 rounded-2xl border border-borda bg-areia-clara p-4">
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

function CustomOrdersSkeleton() {
  const texts = useShopTexts();
  return (
    <div role="status" aria-live="polite" className="min-h-24">
      <span className="sr-only">{texts.state.loading}</span>
      <div aria-hidden="true" className="flex flex-col gap-2">
        <div className={cn(shopSkeletonClass, "h-6 w-1/3")} />
        <div className={cn(shopSkeletonClass, "h-4 w-1/2")} />
        <div className={cn(shopSkeletonClass, "h-4 w-2/3")} />
      </div>
    </div>
  );
}

export function CustomOrdersSection({
  ordersEmpty,
  query,
}: {
  ordersEmpty: boolean;
  query: UseQueryResult<CustomOrderSummary[]>;
}) {
  const custom = useShopTexts().account.customOrders;
  if (query.isPending) return <CustomOrdersSkeleton />;
  if (query.isError || !query.data) {
    return <ShopError message={custom.loadError} onRetry={() => void query.refetch()} />;
  }
  if (query.data.length === 0) {
    return ordersEmpty ? (
      <AccountCard as={AccountCardElement.Div} tone={AccountCardTone.Notice} className="p-4 sm:p-4">
        <p className="max-w-prose text-sm text-tinta-suave">{custom.hint}</p>
      </AccountCard>
    ) : null;
  }
  return (
    <section className="flex flex-col gap-2" aria-labelledby="custom-orders-heading">
      <h2 id="custom-orders-heading" className="font-display text-xl text-tinta">
        {custom.heading}
      </h2>
      <p className="text-sm text-tinta-suave">{custom.hint}</p>
      <ul aria-label={custom.listLabel} className="flex flex-col gap-3">
        {query.data.map((order) => (
          <CustomOrderRow key={order.number} order={order} />
        ))}
      </ul>
    </section>
  );
}
