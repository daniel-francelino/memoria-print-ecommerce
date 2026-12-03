import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account/account-message";
import { SecurityEventsList } from "@/components/site/shop/account/security-events-list";
import { SessionsRow } from "@/components/site/shop/account/sessions-row";
import { useAccountRun } from "@/components/site/shop/account/use-account-run";
import { useSessionExpiry } from "@/components/site/shop/account/use-session-expiry";
import { ShopError, ShopLoading } from "@/components/site/shop/shop-states";
import { shopLinkClass, shopSecondaryButtonClass } from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { QueryKey } from "@/lib/shared/query-keys";
import { stepUpHref } from "@/lib/site/shop/account/account-area";
import { ACCOUNT_SETTINGS_PATH } from "@/lib/site/shop/account/account-paths";
import { hasOtherSessions, sessionRowsOf } from "@/lib/site/shop/account/account-security-view";
import {
  listAccountSessions,
  revokeAccountSession,
  revokeOtherSessions,
} from "@/lib/site/shop/account/account-security.functions";
import {
  ACCOUNT_SESSIONS_PATH,
  AccountQuery,
} from "@/lib/site/shop/account/account-settings-paths";
import { AccountActionReason } from "@/lib/site/shop/account/account-types";

const LOAD_FAILED = "account_sessions_load_failed";

export function SessionsPanel({ stepUpActive }: { stepUpActive: boolean }) {
  const texts = useShopTexts().account.sessions;
  const genericError = useShopTexts().account.state.body.generic;
  const language = useShopLanguage();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { busy, error, run } = useAccountRun();
  const [notice, setNotice] = useState<string | null>(null);

  const query = useQuery({
    queryKey: [AccountQuery.Sessions],
    queryFn: async () => {
      const items = await listAccountSessions({ data: {} });
      if (items.length === 0) throw new Error(LOAD_FAILED);
      return items;
    },
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  useSessionExpiry(query.isError);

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

  const goStepUp = () => router.navigate({ href: stepUpHref(ACCOUNT_SESSIONS_PATH) });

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
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-4">
        {query.isPending ? <ShopLoading /> : null}
        {query.isError ? (
          <ShopError message={texts.loadError} onRetry={() => void query.refetch()} />
        ) : null}
        {query.data ? (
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
        <AccountMessage message={error} kind={AccountMessageKind.Error} />
        <AccountMessage message={notice} />
        {query.data ? (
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
      <a href={ACCOUNT_SETTINGS_PATH} className={shopLinkClass}>
        {texts.back}
      </a>
    </div>
  );
}
