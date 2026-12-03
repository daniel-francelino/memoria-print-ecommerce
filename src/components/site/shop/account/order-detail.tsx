import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AccountShell, AccountShellWidth } from "@/components/site/shop/account/account-shell";
import { AccountState, AccountStateKind } from "@/components/site/shop/account/account-state";
import { useSessionExpiry } from "@/components/site/shop/account/use-session-expiry";
import { ShopError, ShopLoading, ShopLoadingVariant } from "@/components/site/shop/shop-states";
import { shopMutedLinkClass } from "@/components/site/shop/shop-styles";
import { TrackingOrderView } from "@/components/site/shop/tracking-order-view";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { QueryKey } from "@/lib/shared/query-keys";
import { getAccountOrder } from "@/lib/site/shop/account/account-orders.functions";
import { isOrderNumber } from "@/lib/site/shop/account/account-area";

const LOAD_FAILED = "account_order_load_failed";

const lookup = async (number: string) => {
  const result = await getAccountOrder({ data: { number } });
  if (result.ok) return result.order;
  if (result.notFound) return null;
  throw new Error(LOAD_FAILED);
};

export function OrderDetail({ number }: { number: string }) {
  const texts = useShopTexts().account;
  const valid = isOrderNumber(number);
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
    return <ShopError message={texts.state.body.generic} onRetry={() => void query.refetch()} />;
  }
  if (!query.data) return <ShopLoading variant={ShopLoadingVariant.Cart} />;
  return (
    <AccountShell heading={query.data.number} width={AccountShellWidth.App}>
      <Link to="/account" className={shopMutedLinkClass}>
        {texts.orderDetail.back}
      </Link>
      <TrackingOrderView order={query.data} showNumber={false} />
    </AccountShell>
  );
}
