import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { AccountShell, AccountShellWidth } from "@/components/site/shop/account/account-shell";
import { AccountState, AccountStateKind } from "@/components/site/shop/account/account-state";
import { useSessionExpiry } from "@/components/site/shop/account/use-session-expiry";
import { SupportCloseButton } from "@/components/site/shop/support/support-close-button";
import { SupportMessages } from "@/components/site/shop/support/support-messages";
import { SupportReplyForm } from "@/components/site/shop/support/support-reply-form";
import { ShopLoading, ShopLoadingVariant } from "@/components/site/shop/shop-states";
import { shopLinkClass, shopMutedLinkClass } from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { formatDate } from "@/lib/shared/format";
import { QueryKey } from "@/lib/shared/query-keys";
import { SupportFailure } from "@/lib/site/shop/support/support-outcome";
import { getSupportTicket } from "@/lib/site/shop/support/support.functions";
import {
  SupportThreadMode,
  canCloseSupportTicket,
  parseSupportNumberParam,
  supportCategoryLabel,
  supportStatusHint,
  supportStatusLabel,
  supportThreadMode,
} from "@/lib/site/shop/support/support-view";
import { SupportStatus } from "@/lib/site/support/support-types";

const LOAD_FAILED = "account_support_ticket_load_failed";

const lookup = async (number: number) => {
  const result = await getSupportTicket({ data: { number } });
  if (result.ok) return result.ticket;
  if (result.reason === SupportFailure.NotFound) return null;
  throw new Error(LOAD_FAILED);
};

export function SupportThread({ number: raw }: { number: string }) {
  const lang = useShopLanguage();
  const texts = useShopTexts().support;
  const queryClient = useQueryClient();
  const number = parseSupportNumberParam(raw);
  const [notice, setNotice] = useState<{ message: string; kind: AccountMessageKind } | null>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  const query = useQuery({
    queryKey: [QueryKey.AccountSupportTicket, number],
    queryFn: () => lookup(number ?? 0),
    enabled: number !== null,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  useSessionExpiry(query.isError);

  useEffect(() => {
    if (notice) noticeRef.current?.focus({ preventScroll: true });
  }, [notice]);

  const refresh = (message: string) => {
    queryClient.removeQueries({ queryKey: [QueryKey.AccountSupportList] });
    void queryClient.invalidateQueries({ queryKey: [QueryKey.AccountSupportTicket] });
    setNotice({ message, kind: AccountMessageKind.Info });
  };

  if (number === null || (query.isSuccess && query.data === null)) {
    return (
      <AccountShell heading={texts.notFoundTitle} width={AccountShellWidth.App}>
        <p className="text-tinta-suave">{texts.notFoundBody}</p>
        <Link to="/$lang/account/support" params={{ lang }} className={shopLinkClass}>
          {texts.back}
        </Link>
      </AccountShell>
    );
  }
  if (query.isError) {
    return <AccountState kind={AccountStateKind.Generic} onRetry={() => void query.refetch()} />;
  }
  const ticket = query.data;
  if (!ticket) {
    return (
      <AccountShell heading={texts.threadTitle} width={AccountShellWidth.App}>
        <ShopLoading variant={ShopLoadingVariant.Orders} />
      </AccountShell>
    );
  }

  const mode = supportThreadMode(ticket, new Date());
  const canReply = mode === SupportThreadMode.Reply || mode === SupportThreadMode.ReopenByReply;

  return (
    <AccountShell
      heading={ticket.subject}
      lead={texts.ticketNumber(ticket.number)}
      width={AccountShellWidth.App}
    >
      <Link to="/$lang/account/support" params={{ lang }} className={shopMutedLinkClass}>
        {texts.back}
      </Link>
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-tinta-suave">
          <span className="rounded-md border border-borda px-2 py-0.5 text-xs font-semibold text-tinta">
            {supportStatusLabel(texts, ticket.status)}
          </span>
          <span>{supportCategoryLabel(texts, ticket.category)}</span>
          {ticket.orderNumber ? <span>{texts.orderRef(ticket.orderNumber)}</span> : null}
          <span>{texts.openedOn(formatDate(ticket.createdAt))}</span>
        </div>
        <p className="text-sm text-tinta-suave">{supportStatusHint(texts, ticket.status)}</p>
      </div>
      <AccountMessage
        focusRef={noticeRef}
        message={notice?.message}
        kind={notice?.kind ?? AccountMessageKind.Info}
      />
      <SupportMessages number={ticket.number} messages={ticket.messages} />
      {canReply ? (
        <SupportReplyForm
          number={ticket.number}
          reopenHint={mode === SupportThreadMode.ReopenByReply}
          onSent={() => refresh(texts.replyDone)}
        />
      ) : null}
      {mode === SupportThreadMode.Expired ? (
        <div className="flex flex-col items-start gap-2 border-t border-borda pt-6">
          <p className="text-tinta-suave">{texts.closedExpired}</p>
          <Link to="/$lang/account/support/new" params={{ lang }} className={shopLinkClass}>
            {texts.newRequest}
          </Link>
        </div>
      ) : null}
      {mode === SupportThreadMode.Unavailable && ticket.status !== SupportStatus.Closed ? (
        <p className="border-t border-borda pt-6 text-tinta-suave">{texts.replyUnavailable}</p>
      ) : null}
      {canCloseSupportTicket(ticket.status) ? (
        <div>
          <SupportCloseButton
            number={ticket.number}
            onClosed={() => refresh(texts.closeDone)}
            onFailed={(message) => setNotice({ message, kind: AccountMessageKind.Error })}
          />
        </div>
      ) : null}
    </AccountShell>
  );
}
