import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { AccountShell, AccountShellWidth } from "@/components/site/shop/account/account-shell";
import { AccountState, AccountStateKind } from "@/components/site/shop/account/account-state";
import { useSessionExpiry } from "@/components/site/shop/account/use-session-expiry";
import { TooltipProvider } from "@/components/shared/ui/tooltip";
import { SupportChatHeader } from "@/components/site/shop/support/support-chat-header";
import { SupportCloseButton } from "@/components/site/shop/support/support-close-button";
import { PendingStatus, type PendingReply } from "@/components/site/shop/support/support-pending";
import { useVisualViewportFit } from "@/components/site/shop/support/use-visual-viewport-fit";
import { SupportMessages } from "@/components/site/shop/support/support-messages";
import { SupportReplyForm } from "@/components/site/shop/support/support-reply-form";
import { ShopLoading, ShopLoadingVariant } from "@/components/site/shop/shop-states";
import { shopLinkClass } from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { QueryKey } from "@/lib/shared/query-keys";
import { SupportFailure } from "@/lib/site/shop/support/support-outcome";
import { getSupportTicket } from "@/lib/site/shop/support/support.functions";
import {
  SupportThreadMode,
  canCloseSupportTicket,
  parseSupportNumberParam,
  supportStatusHint,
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
  const [scrollSignal, setScrollSignal] = useState(0);
  const [pending, setPending] = useState<PendingReply | null>(null);
  const [retrySignal, setRetrySignal] = useState(0);
  const cardRef = useRef<HTMLDivElement>(null);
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
  useVisualViewportFit(cardRef);

  useEffect(() => {
    if (notice) noticeRef.current?.focus({ preventScroll: true });
  }, [notice]);

  const refresh = (message: string | null): Promise<void> => {
    queryClient.removeQueries({ queryKey: [QueryKey.AccountSupportList] });
    setNotice(message ? { message, kind: AccountMessageKind.Info } : null);
    return queryClient.invalidateQueries({ queryKey: [QueryKey.AccountSupportTicket] });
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
    <AccountShell heading={ticket.subject} width={AccountShellWidth.App}>
      <AccountMessage
        focusRef={noticeRef}
        message={notice?.message}
        kind={notice?.kind ?? AccountMessageKind.Info}
      />
      <TooltipProvider delayDuration={200}>
        <div
          ref={cardRef}
          className="flex h-[calc(100dvh-16rem)] min-h-[28rem] w-full max-w-[45rem] flex-col overflow-hidden rounded-2xl border border-borda bg-areia-clara"
        >
          <SupportChatHeader
            status={ticket.status}
            category={ticket.category}
            orderNumber={ticket.orderNumber}
            action={
              canCloseSupportTicket(ticket.status) ? (
                <SupportCloseButton
                  number={ticket.number}
                  onClosed={() => refresh(texts.closeDone)}
                  onFailed={(message) => setNotice({ message, kind: AccountMessageKind.Error })}
                />
              ) : null
            }
          />
          <SupportMessages
            number={ticket.number}
            messages={ticket.messages}
            statusHint={supportStatusHint(texts, ticket.status)}
            scrollSignal={scrollSignal}
            pending={pending}
            onRetry={() => setRetrySignal((value) => value + 1)}
            onDiscard={() => setPending(null)}
          />
          {mode === SupportThreadMode.ReopenByReply ? (
            <p className="flex shrink-0 items-center gap-2 border-t border-borda px-3 py-2 text-xs text-tinta-suave sm:px-5">
              <Lock className="size-4 shrink-0" aria-hidden />
              <span>
                <span className="font-semibold text-tinta">{texts.closedBanner}. </span>
                {texts.closedReopen}
              </span>
            </p>
          ) : null}
          {canReply ? (
            <SupportReplyForm
              number={ticket.number}
              subject={ticket.subject}
              messageCount={ticket.messages.length}
              retrySignal={retrySignal}
              onPending={(next) => {
                setPending(next);
                if (next?.status === PendingStatus.Sending) setScrollSignal((value) => value + 1);
              }}
              onSent={() => {
                void refresh(null).finally(() => setPending(null));
              }}
            />
          ) : null}
          {mode === SupportThreadMode.Expired ? (
            <div className="flex shrink-0 flex-col items-start gap-1 border-t border-borda px-3 py-3 sm:px-5">
              <p className="flex items-center gap-2 text-sm text-tinta-suave">
                <Lock className="size-4 shrink-0" aria-hidden />
                <span>
                  <span className="font-semibold text-tinta">{texts.closedBanner}. </span>
                  {texts.closedExpired}
                </span>
              </p>
              <Link to="/$lang/account/support/new" params={{ lang }} className={shopLinkClass}>
                {texts.newRequest}
              </Link>
            </div>
          ) : null}
          {mode === SupportThreadMode.Unavailable && ticket.status !== SupportStatus.Closed ? (
            <p className="shrink-0 border-t border-borda px-3 py-3 text-sm text-tinta-suave sm:px-5">
              {texts.replyUnavailable}
            </p>
          ) : null}
        </div>
      </TooltipProvider>
    </AccountShell>
  );
}
