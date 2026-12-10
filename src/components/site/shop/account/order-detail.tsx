import { Link } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import { AccountCard, AccountCardElement } from "@/components/site/shop/account/account-card";
import { useQuery } from "@tanstack/react-query";
import { AccountShell, AccountShellWidth } from "@/components/site/shop/account/account-shell";
import { AccountState, AccountStateKind } from "@/components/site/shop/account/account-state";
import { useSessionExpiry } from "@/components/site/shop/account/use-session-expiry";
import { ShopLoading, ShopLoadingVariant } from "@/components/site/shop/shop-states";
import { OrderCancel } from "@/components/site/shop/account/order-cancel";
import { OrderInvoices } from "@/components/site/shop/account/order-invoices";
import { ReorderButton } from "@/components/site/shop/account/reorder-button";
import {
  shopButtonIconClass,
  shopLinkClass,
  shopMutedLinkClass,
  shopSecondaryButtonClass,
} from "@/components/site/shop/shop-styles";
import { TrackingOrderView } from "@/components/site/shop/tracking-order-view";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { EMAIL_ADDRESS, mailtoUrl } from "@/lib/shared/contact";
import { cn } from "@/lib/shared/utils";
import { QueryKey } from "@/lib/shared/query-keys";
import { getAccountOrder } from "@/lib/site/shop/account/account-orders.functions";
import { supportOrderSubject } from "@/lib/site/shop/support/support-view";
import { isOrderNumber } from "@/lib/site/shop/account/account-area";
import { trackPath } from "@/lib/shared/content/store-paths";

const LOAD_FAILED = "account_order_load_failed";

const lookup = async (number: string) => {
  const result = await getAccountOrder({ data: { number } });
  if (result.ok) return result.order;
  if (result.notFound) return null;
  throw new Error(LOAD_FAILED);
};

export function OrderDetail({ number }: { number: string }) {
  const lang = useShopLanguage();
  const shopTexts = useShopTexts();
  const texts = shopTexts.account;
  const supportTexts = shopTexts.support;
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
    return <AccountState kind={AccountStateKind.Generic} onRetry={() => void query.refetch()} />;
  }
  if (!query.data) return <ShopLoading variant={ShopLoadingVariant.Orders} />;
  return (
    <AccountShell heading={query.data.number} width={AccountShellWidth.App}>
      <Link
        to="/$lang/account"
        params={{ lang }}
        className={cn(shopMutedLinkClass, "gap-1 self-start")}
      >
        <ChevronLeft className={shopButtonIconClass} aria-hidden />
        {texts.orderDetail.back}
      </Link>
      <AccountCard as={AccountCardElement.Div}>
        <TrackingOrderView order={query.data} showNumber={false} />
      </AccountCard>
      <OrderInvoices number={query.data.number} />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <ReorderButton number={query.data.number} />
        <Link
          to="/$lang/account/support/new"
          params={{ lang }}
          search={{ order: query.data.number }}
          className={shopSecondaryButtonClass}
        >
          {supportTexts.orderHelp}
        </Link>
        <a
          href={mailtoUrl(supportOrderSubject(supportTexts, query.data.number))}
          className={shopMutedLinkClass}
        >
          {supportTexts.emailFallback} {EMAIL_ADDRESS}
        </a>
      </div>
      <p className="text-sm text-tinta-suave">
        {texts.orderDetail.codeNote}{" "}
        <a href={trackPath(lang)} className={shopLinkClass}>
          {texts.orderDetail.codeNoteLink}
        </a>
      </p>
      <OrderCancel number={query.data.number} />
    </AccountShell>
  );
}
