import { ChevronDown, MessageCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { SupportBubble } from "@/components/site/shop/support/support-bubble";
import { SupportPendingBubble } from "@/components/site/shop/support/support-pending-bubble";
import type { PendingReply } from "@/components/site/shop/support/support-pending";
import { shopSecondaryButtonClass } from "@/components/site/shop/shop-styles";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { cn } from "@/lib/shared/utils";
import { formatDate } from "@/lib/shared/format";
import { groupSupportMessagesByDay, supportDayLabel } from "@/lib/site/shop/support/support-view";
import type { SupportMessageView } from "@/lib/site/support/support-types";

const NEAR_BOTTOM_PX = 120;
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

export function SupportMessages({
  number,
  messages,
  statusHint,
  scrollSignal,
  pending,
  onRetry,
  onDiscard,
}: {
  number: number;
  messages: readonly SupportMessageView[];
  statusHint: string;
  scrollSignal: number;
  pending: PendingReply | null;
  onRetry: () => void;
  onDiscard: () => void;
}) {
  const texts = useShopTexts().support;
  const days = groupSupportMessagesByDay(messages);
  const now = new Date();
  const containerRef = useRef<HTMLDivElement>(null);
  const seenRef = useRef<Set<string> | null>(null);
  const known = seenRef.current;
  const nextSeen = new Set(messages.map((message) => message.id));

  useEffect(() => {
    seenRef.current = nextSeen;
  });

  const [hasNew, setHasNew] = useState(false);
  const nearBottomRef = useRef(true);
  const lastSignalRef = useRef(scrollSignal);
  const firstRef = useRef(true);
  const showPending = pending !== null && messages.length <= pending.baseCount;
  const itemCount = messages.length + (showPending ? 1 : 0);

  const scrollToEnd = (smooth: boolean) => {
    const element = containerRef.current;
    if (!element) return;
    const reduced = window.matchMedia(REDUCED_MOTION_QUERY).matches;
    element.scrollTo({
      top: element.scrollHeight,
      behavior: smooth && !reduced ? "smooth" : "auto",
    });
    setHasNew(false);
  };

  useEffect(() => {
    const own = lastSignalRef.current !== scrollSignal;
    lastSignalRef.current = scrollSignal;
    if (firstRef.current || own || nearBottomRef.current) {
      scrollToEnd(!firstRef.current);
    } else {
      setHasNew(true);
    }
    firstRef.current = false;
  }, [scrollSignal, itemCount]);

  const onScroll = () => {
    const element = containerRef.current;
    if (!element) return;
    nearBottomRef.current =
      element.scrollHeight - element.scrollTop - element.clientHeight <= NEAR_BOTTOM_PX;
    if (nearBottomRef.current) setHasNew(false);
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={containerRef}
        onScroll={onScroll}
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        aria-label={texts.messagesLabel}
        tabIndex={0}
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-3 py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-5"
      >
        <p className="mx-auto max-w-prose text-center text-xs text-tinta-suave">{statusHint}</p>
        {days.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 text-tinta-suave">
            <MessageCircle className="size-8" aria-hidden />
            <p>{texts.emptyChat}</p>
          </div>
        ) : null}
        {days.map((day) => {
          const firstMessage = day.groups[0]?.messages[0];
          if (!firstMessage) return null;
          return (
            <section key={day.dayKey} className="flex flex-col gap-3">
              <time
                dateTime={firstMessage.createdAt}
                className="mx-auto rounded-full border border-borda bg-areia-clara px-3 py-0.5 text-xs text-tinta-suave"
              >
                {supportDayLabel(texts, firstMessage.createdAt, now, formatDate)}
              </time>
              <ol className="flex flex-col gap-3">
                {day.groups.flatMap((group) =>
                  group.messages.map((message, index) => (
                    <SupportBubble
                      key={message.id}
                      number={number}
                      author={group.author}
                      message={message}
                      first={index === 0}
                      animate={known !== null && !known.has(message.id)}
                    />
                  )),
                )}
              </ol>
            </section>
          );
        })}
        {showPending && pending ? (
          <ol className="flex flex-col gap-3">
            <SupportPendingBubble pending={pending} onRetry={onRetry} onDiscard={onDiscard} />
          </ol>
        ) : null}
      </div>
      {hasNew ? (
        <button
          type="button"
          onClick={() => scrollToEnd(true)}
          className={cn(
            shopSecondaryButtonClass,
            "absolute bottom-3 left-1/2 -translate-x-1/2 gap-1 bg-areia-clara px-4 py-2",
          )}
        >
          <ChevronDown className="size-4" aria-hidden />
          {texts.newMessages}
        </button>
      ) : null}
    </div>
  );
}
