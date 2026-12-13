import { Link } from "@tanstack/react-router";
import { ChevronDown, LifeBuoy, Plus } from "lucide-react";
import { AccountEmptyState } from "@/components/site/shop/account/account-empty-state";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { AccountShell, AccountShellWidth } from "@/components/site/shop/account/account-shell";
import { useSessionExpiry } from "@/components/site/shop/account/use-session-expiry";
import { ShopError, ShopLoading, ShopLoadingVariant } from "@/components/site/shop/shop-states";
import {
  shopButtonContentClass,
  shopButtonIconClass,
  shopLinkClass,
  shopSecondaryButtonClass,
} from "@/components/site/shop/shop-styles";
import { SupportRow } from "@/components/site/shop/support/support-row";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { cn } from "@/lib/shared/utils";
import { QueryKey } from "@/lib/shared/query-keys";
import { siteButtonClass } from "@/lib/site/button-class";
import { listSupportTickets } from "@/lib/site/shop/support/support.functions";
import { mergeSupportPages } from "@/lib/site/shop/support/support-view";

const LOAD_FAILED = "account_support_list_load_failed";
const ROW_ATTRIBUTE = "data-support-row";

export function SupportList() {
  const lang = useShopLanguage();
  const shopTexts = useShopTexts();
  const texts = shopTexts.support;
  const listRef = useRef<HTMLUListElement>(null);
  const focusFrom = useRef<number | null>(null);
  const query = useInfiniteQuery({
    queryKey: [QueryKey.AccountSupportList],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const result = await listSupportTickets({ data: { cursor: pageParam } });
      if (!result.ok) throw new Error(LOAD_FAILED);
      return result;
    },
    getNextPageParam: (last) => last.next,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  useSessionExpiry(query.isError);
  const items = mergeSupportPages(query.data?.pages ?? []);

  useEffect(() => {
    const from = focusFrom.current;
    if (from === null || query.isFetchingNextPage || items.length <= from) return;
    focusFrom.current = null;
    listRef.current
      ?.querySelector<HTMLElement>(`[${ROW_ATTRIBUTE}="${from}"]`)
      ?.focus({ preventScroll: false });
  }, [items.length, query.isFetchingNextPage]);

  const loadMore = () => {
    focusFrom.current = items.length;
    void query.fetchNextPage();
  };

  const action = (
    <Link
      to="/$lang/account/support/new"
      params={{ lang }}
      className={siteButtonClass("md", shopButtonContentClass)}
    >
      <Plus className={shopButtonIconClass} aria-hidden />
      {texts.newRequest}
    </Link>
  );

  let content;
  if (query.isPending) {
    content = <ShopLoading variant={ShopLoadingVariant.Orders} />;
  } else if (query.isError && !query.data) {
    content = <ShopError message={texts.loadError} onRetry={() => void query.refetch()} />;
  } else if (items.length === 0) {
    content = (
      <AccountEmptyState
        icon={LifeBuoy}
        title={texts.emptyTitle}
        body={texts.emptyBody}
        action={
          <Link
            to="/$lang/account/support/new"
            params={{ lang }}
            className={siteButtonClass("md", shopButtonContentClass)}
          >
            <Plus className={shopButtonIconClass} aria-hidden />
            {texts.emptyCta}
          </Link>
        }
      />
    );
  } else {
    content = (
      <div className="flex flex-col gap-4">
        <ul ref={listRef} aria-label={texts.listLabel} className="flex flex-col gap-3">
          {items.map((ticket, index) => (
            <SupportRow key={ticket.number} ticket={ticket} index={index} />
          ))}
        </ul>
        {query.isFetchNextPageError ? (
          <div className="flex flex-col items-start gap-1">
            <AccountMessage message={texts.loadError} kind={AccountMessageKind.Error} />
            <button type="button" onClick={loadMore} className={shopLinkClass}>
              {shopTexts.state.retry}
            </button>
          </div>
        ) : null}
        {query.hasNextPage && !query.isFetchNextPageError ? (
          <button
            type="button"
            disabled={query.isFetchingNextPage}
            onClick={loadMore}
            className={cn(shopSecondaryButtonClass, shopButtonContentClass)}
          >
            <ChevronDown className={shopButtonIconClass} aria-hidden />
            {texts.loadMore}
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <AccountShell
      heading={texts.listHeading}
      lead={texts.listLead}
      headerAction={items.length > 0 ? action : undefined}
      width={AccountShellWidth.App}
    >
      {content}
    </AccountShell>
  );
}
