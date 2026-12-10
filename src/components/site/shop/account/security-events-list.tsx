import { useQuery } from "@tanstack/react-query";
import { useId } from "react";
import { ShopError, ShopLoading } from "@/components/site/shop/shop-states";
import { shopAccountCardClass } from "@/components/site/shop/shop-styles";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { formatDateTime } from "@/lib/shared/format";
import { cn } from "@/lib/shared/utils";
import { listSecurityEvents } from "@/lib/site/shop/account/account-security.functions";
import { securityEventLabel } from "@/lib/site/shop/account/account-security-view";
import { AccountQuery } from "@/lib/site/shop/account/account-settings-paths";

export function SecurityEventsList() {
  const texts = useShopTexts().account.sessions.activity;
  const headingId = useId();
  const query = useQuery({
    queryKey: [AccountQuery.SecurityEvents],
    queryFn: () => listSecurityEvents({ data: {} }),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });

  return (
    <section
      aria-labelledby={headingId}
      className={cn(shopAccountCardClass, "flex flex-col gap-3")}
    >
      <h2 id={headingId} className="font-display text-xl text-tinta">
        {texts.heading}
      </h2>
      {query.isPending ? <ShopLoading /> : null}
      {query.isError ? (
        <ShopError message={texts.loadError} onRetry={() => void query.refetch()} />
      ) : null}
      {query.data && query.data.length === 0 ? (
        <p className="text-sm text-tinta-suave">{texts.empty}</p>
      ) : null}
      {query.data && query.data.length > 0 ? (
        <ul aria-label={texts.listLabel} className="flex flex-col">
          {query.data.map((event, index) => (
            <li
              key={`${event.kind}-${event.createdAt}-${index}`}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-borda py-3"
            >
              <span className="text-tinta">
                {securityEventLabel(event.kind, texts.events, texts.unknown)}
              </span>
              <span className="text-sm text-tinta-suave">{formatDateTime(event.createdAt)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
