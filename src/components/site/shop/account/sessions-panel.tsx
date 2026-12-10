import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { SecurityEventsList } from "@/components/site/shop/account/security-events-list";
import { SessionsRow } from "@/components/site/shop/account/sessions-row";
import { useAccountRun } from "@/components/site/shop/account/use-account-run";
import { useSessionExpiry } from "@/components/site/shop/account/use-session-expiry";
import { ShopError, ShopLoading } from "@/components/site/shop/shop-states";
import {
  shopAccountCardClass,
  shopButtonIconClass,
  shopLinkClass,
  shopSecondaryButtonClass,
} from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { cn } from "@/lib/shared/utils";
import { QueryKey } from "@/lib/shared/query-keys";
import { stepUpHref } from "@/lib/site/shop/account/account-area";
import { AccountRoute, accountPath } from "@/lib/shared/content/store-paths";
import { hasOtherSessions, sessionRowsOf } from "@/lib/site/shop/account/account-security-view";
import {
  listAccountSessions,
  revokeAccountSession,
  revokeOtherSessions,
} from "@/lib/site/shop/account/account-security.functions";
import { AccountQuery } from "@/lib/site/shop/account/account-settings-paths";
import { AccountActionReason } from "@/lib/site/shop/account/account-types";

export function SessionsPanel({ stepUpActive }: { stepUpActive: boolean }) {
  const lang = useShopLanguage();
  const texts = useShopTexts().account.sessions;
  const genericError = useShopTexts().account.state.body.generic;
  const retryText = useShopTexts().state.retry;
  const language = useShopLanguage();
  const router = useRouter();
  const queryClient = useQueryClient();
  const statusRef = useRef<HTMLDivElement>(null);
  const { busy, error, run } = useAccountRun(statusRef);
  const [notice, setNotice] = useState<string | null>(null);

  const query = useQuery({
    queryKey: [AccountQuery.Sessions],
    queryFn: () => listAccountSessions({ data: {} }),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const unavailable = query.isSuccess && query.data.length === 0;
  useSessionExpiry(query.isError || unavailable);

  const rows = useMemo(
    () => sessionRowsOf(query.data ?? [], language, texts.unknownDevice),
    [query.data, language, texts.unknownDevice],
  );

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: [AccountQuery.Sessions] }),
      queryClient.invalidateQueries({ queryKey: [AccountQuery.SecurityEvents] }),
    ]);
  };

  const goStepUp = () =>
    router.navigate({
      href: stepUpHref(lang, accountPath(lang, AccountRoute.Settings, AccountRoute.Sessions)),
    });

  const revokeOne = (id: string) =>
    run(async () => {
      setNotice(null);
      const result = await revokeAccountSession({ data: { id } });
      if (!result.ok) return genericError;
      setNotice(texts.revoked);
      await refresh();
      return null;
    });

  const revokeOthers = () =>
    run(async () => {
      setNotice(null);
      if (!stepUpActive) {
        await goStepUp();
        return null;
      }
      const result = await revokeOtherSessions({ data: {} });
      if (result.ok) {
        setNotice(texts.revokeOthersDone);
        await queryClient.invalidateQueries({ queryKey: [QueryKey.AccountSession] });
        await refresh();
        return null;
      }
      if (result.reason === AccountActionReason.StepUpRequired) {
        await goStepUp();
        return null;
      }
      return genericError;
    });

  return (
    <div className="flex flex-col gap-4">
      <section className={cn(shopAccountCardClass, "flex flex-col gap-4")}>
        {query.isPending ? <ShopLoading /> : null}
        {query.isError ? (
          <ShopError message={texts.loadError} onRetry={() => void query.refetch()} />
        ) : null}
        {unavailable ? (
          <>
            <ul aria-label={texts.listLabel} className="flex flex-col">
              <li className="flex flex-col gap-1 border-b border-borda py-4">
                <span className="rounded-md border border-borda px-2 py-0.5 text-xs font-semibold self-start">
                  {texts.current}
                </span>
              </li>
            </ul>
            <div className="flex flex-col items-start gap-1">
              <p className="text-sm text-tinta-suave">{texts.listUnavailable}</p>
              <button type="button" onClick={() => void query.refetch()} className={shopLinkClass}>
                {retryText}
              </button>
            </div>
          </>
        ) : null}
        {query.data && !unavailable ? (
          <ul aria-label={texts.listLabel} className="flex flex-col">
            {rows.map((row) => (
              <SessionsRow
                key={row.id}
                row={row}
                busy={busy}
                onRevoke={(id) => void revokeOne(id)}
              />
            ))}
          </ul>
        ) : null}
        <AccountMessage
          focusRef={statusRef}
          message={error ?? notice}
          kind={error ? AccountMessageKind.Error : AccountMessageKind.Info}
        />
        {query.data && !unavailable ? (
          <div className="flex flex-col items-start gap-2">
            {hasOtherSessions(rows) ? (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void revokeOthers()}
                  className={shopSecondaryButtonClass}
                >
                  {texts.revokeOthers}
                </button>
                {stepUpActive ? null : (
                  <p className="text-sm text-tinta-suave">{texts.stepUpHint}</p>
                )}
              </>
            ) : (
              <p className="text-sm text-tinta-suave">{texts.noOthers}</p>
            )}
          </div>
        ) : null}
      </section>
      <SecurityEventsList />
      <a
        href={accountPath(lang, AccountRoute.Settings)}
        className={cn(shopLinkClass, "gap-1 self-start")}
      >
        <ChevronLeft className={shopButtonIconClass} aria-hidden />
        {texts.back}
      </a>
    </div>
  );
}
