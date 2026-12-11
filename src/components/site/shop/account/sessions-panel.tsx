import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { ChevronLeft, MonitorSmartphone, ShieldCheck } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { SecurityEventsList } from "@/components/site/shop/account/security-events-list";
import { SessionsRow } from "@/components/site/shop/account/sessions-row";
import { useAccountRun } from "@/components/site/shop/account/use-account-run";
import { useSessionExpiry } from "@/components/site/shop/account/use-session-expiry";
import { AccountCard } from "@/components/site/shop/account/account-card";
import { SessionsListSkeleton } from "@/components/site/shop/account/sessions-skeleton";
import { ShopError } from "@/components/site/shop/shop-states";
import {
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

const REVOKE_OTHERS_ID = "others";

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
  const [pendingId, setPendingId] = useState<string | null>(null);
  const hintId = useId();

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
      setPendingId(id);
      const result = await revokeAccountSession({ data: { id } });
      if (!result.ok) return genericError;
      setNotice(texts.revoked);
      await refresh();
      return null;
    });

  const revokeOthers = () =>
    run(async () => {
      setNotice(null);
      setPendingId(REVOKE_OTHERS_ID);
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

  const loaded = query.data && !unavailable;
  const othersExist = hasOtherSessions(rows);

  return (
    <div className="flex flex-col gap-4">
      <AccountCard title={texts.devicesHeading} icon={MonitorSmartphone} index={0}>
        {query.isPending ? <SessionsListSkeleton /> : null}
        {query.isError ? (
          <ShopError message={texts.loadError} onRetry={() => void query.refetch()} />
        ) : null}
        {unavailable ? (
          <div className="flex flex-col items-start gap-1">
            <p className="text-sm text-tinta-suave">{texts.listUnavailable}</p>
            <button type="button" onClick={() => void query.refetch()} className={shopLinkClass}>
              {retryText}
            </button>
          </div>
        ) : null}
        {loaded ? (
          <>
            <p className="text-sm text-tinta-suave">{texts.deviceCount(rows.length)}</p>
            <ul aria-label={texts.listLabel} className="flex flex-col">
              {rows.map((row) => (
                <SessionsRow
                  key={row.id}
                  row={row}
                  revoking={busy && pendingId === row.id}
                  disabled={busy}
                  onRevoke={(id) => void revokeOne(id)}
                />
              ))}
            </ul>
            {othersExist ? null : (
              <div className="flex items-start gap-3 rounded-xl border border-borda p-4">
                <ShieldCheck className="mt-0.5 size-5 shrink-0 text-tinta" aria-hidden />
                <div className="flex flex-col gap-1">
                  <p className="font-medium text-tinta">{texts.onlyThisDeviceTitle}</p>
                  <p className="text-sm text-tinta-suave">{texts.onlyThisDeviceBody}</p>
                </div>
              </div>
            )}
          </>
        ) : null}
        <AccountMessage
          focusRef={statusRef}
          message={error ?? notice}
          kind={error ? AccountMessageKind.Error : AccountMessageKind.Info}
        />
        {loaded && othersExist ? (
          <div className="flex flex-col items-stretch gap-2 sm:items-start">
            <button
              type="button"
              disabled={busy}
              aria-busy={busy && pendingId === REVOKE_OTHERS_ID}
              aria-describedby={stepUpActive ? undefined : hintId}
              onClick={() => void revokeOthers()}
              className={shopSecondaryButtonClass}
            >
              {busy && pendingId === REVOKE_OTHERS_ID ? texts.revoking : texts.revokeOthers}
            </button>
            {stepUpActive ? null : (
              <p id={hintId} className="text-sm text-tinta-suave">
                {texts.stepUpHint}
              </p>
            )}
          </div>
        ) : null}
      </AccountCard>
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
