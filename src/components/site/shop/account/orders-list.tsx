import { Link } from "@tanstack/react-router";
import { ArrowRight, Package } from "lucide-react";
import { AccountEmptyState } from "@/components/site/shop/account/account-empty-state";
import { useInfiniteQuery } from "@tanstack/react-query";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { CustomOrdersSection } from "@/components/site/shop/account/custom-orders-section";
import { useCustomOrders } from "@/components/site/shop/account/use-custom-orders";
import { OrderRow } from "@/components/site/shop/account/order-row";
import { UnpaidOrdersSection } from "@/components/site/shop/account/unpaid-orders-section";
import { useUnpaidOrders } from "@/components/site/shop/account/use-unpaid-orders";
import { useSessionExpiry } from "@/components/site/shop/account/use-session-expiry";
import { ShopError, ShopLoading, ShopLoadingVariant } from "@/components/site/shop/shop-states";
import {
  shopButtonContentClass,
  shopButtonIconClass,
  shopLinkClass,
  shopSecondaryButtonClass,
} from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { QueryKey } from "@/lib/shared/query-keys";
import { listAccountOrders } from "@/lib/site/shop/account/account-orders.functions";
import { siteButtonClass } from "@/lib/site/button-class";

const PAGE_SIZE = 10;
const LOAD_FAILED = "account_orders_load_failed";

function OrdersEmpty({
  custom,
  hasUnpaid,
}: {
  custom: ReturnType<typeof useCustomOrders>;
  hasUnpaid: boolean;
}) {
  const texts = useShopTexts().account.orders;
  const language = useShopLanguage();
  const customHasItems = custom.isSuccess && custom.data.length > 0;
  if (hasUnpaid || custom.isPending || customHasItems) {
    return <CustomOrdersSection query={custom} />;
  }
  return (
    <div className="flex flex-col gap-4">
      <AccountEmptyState
        icon={Package}
        title={texts.empty}
        action={
          <Link
            to="/$lang/collection"
            params={{ lang: language }}
            className={siteButtonClass("md", shopButtonContentClass)}
          >
            {texts.emptyCta}
            <ArrowRight className={shopButtonIconClass} aria-hidden />
          </Link>
        }
        secondary={
          <p className="text-sm text-tinta-suave">
            {texts.emptyFavoritesBefore}
            <Link
              to="/$lang/account/favorites"
              params={{ lang: language }}
              className={shopLinkClass}
            >
              {texts.emptyFavoritesLink}
            </Link>
            {texts.emptyFavoritesAfter}
          </p>
        }
      />
      <CustomOrdersSection query={custom} />
    </div>
  );
}

export function OrdersList() {
  const shopTexts = useShopTexts();
  const texts = shopTexts.account.orders;
  const query = useInfiniteQuery({
    queryKey: [QueryKey.AccountOrders],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const result = await listAccountOrders({ data: { cursor: pageParam, limit: PAGE_SIZE } });
      if (!result.ok) throw new Error(LOAD_FAILED);
      return result;
    },
    getNextPageParam: (last) => last.next,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const custom = useCustomOrders();
  const unpaid = useUnpaidOrders();
  useSessionExpiry(query.isError);

  if (query.isPending) return <ShopLoading variant={ShopLoadingVariant.Orders} />;
  if (query.isError && !query.data) {
    return <ShopError message={texts.loadError} onRetry={() => void query.refetch()} />;
  }
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  const hasUnpaid = (unpaid.data ?? []).length > 0;
  if (items.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <UnpaidOrdersSection query={unpaid} />
        <OrdersEmpty custom={custom} hasUnpaid={hasUnpaid || unpaid.isPending} />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <UnpaidOrdersSection query={unpaid} />
      <CustomOrdersSection query={custom} />
      <ul aria-label={texts.listLabel} className="flex flex-col gap-4">
        {items.map((order) => (
          <OrderRow key={order.code} order={order} />
        ))}
      </ul>
      <p className="text-sm text-tinta-suave">
        {texts.countLine(query.hasNextPage ? `${items.length}+` : String(items.length))}
      </p>
      {query.isFetchNextPageError ? (
        <div className="flex flex-col items-start gap-1">
          <AccountMessage message={texts.loadError} kind={AccountMessageKind.Error} />
          <button
            type="button"
            onClick={() => void query.fetchNextPage()}
            className={shopLinkClass}
          >
            {shopTexts.state.retry}
          </button>
        </div>
      ) : null}
      {query.hasNextPage && !query.isFetchNextPageError ? (
        <button
          type="button"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
          className={shopSecondaryButtonClass}
        >
          {texts.loadMore}
        </button>
      ) : null}
    </div>
  );
}
