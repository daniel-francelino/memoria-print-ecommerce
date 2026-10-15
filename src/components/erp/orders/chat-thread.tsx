import { Fragment, type ReactNode } from "react";

import { LOCALE, TIME_ZONE } from "@/lib/shared/format";
import { cn } from "@/lib/shared/utils";

/** A message ready to draw: who it is from relative to the reader, and what to show under it. */
export type ThreadItem = {
  key: string;
  /** `mine` on the right, `other` on the left, `note` (internal) and `system` in the middle. */
  side: "mine" | "other" | "note" | "system";
  text: string;
  /** Who wrote it, shown above the bubble when it is not the reader. */
  name?: string | null;
  at: string;
  /** Small line under the bubble: "Enviando…", "Vista pela equipe", an error. */
  status?: ReactNode;
  /** Something to do with this message (delete, try again), shown next to the time. */
  action?: ReactNode;
  struck?: boolean;
};

const dayFormat = new Intl.DateTimeFormat(LOCALE, {
  timeZone: TIME_ZONE,
  day: "numeric",
  month: "long",
});
const dayKeyFormat = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE });
const timeFormat = new Intl.DateTimeFormat(LOCALE, {
  timeZone: TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
});

const dayKey = (iso: string) => dayKeyFormat.format(new Date(iso));

/** "Hoje", "Ontem" or "12 de outubro". */
const dayLabel = (iso: string, now = new Date()) => {
  const key = dayKey(iso);
  if (key === dayKey(now.toISOString())) return "Hoje";
  if (key === dayKey(new Date(now.getTime() - 24 * 60 * 60_000).toISOString())) return "Ontem";
  return dayFormat.format(new Date(iso));
};

const timeLabel = (iso: string) => timeFormat.format(new Date(iso));

/**
 * The messages of a conversation, oldest first, with a label between days. Text is drawn as plain
 * text (never HTML or Markdown), keeping the line breaks.
 */
export function ChatThread({ items, empty }: { items: ThreadItem[]; empty?: ReactNode }) {
  if (items.length === 0) return <>{empty}</>;

  let previousDay = "";
  return (
    <ul className="space-y-2">
      {items.map((item) => {
        const day = dayKey(item.at);
        const separator = day !== previousDay;
        previousDay = day;
        return (
          <Fragment key={item.key}>
            {separator ? (
              <li className="flex justify-center py-1" aria-hidden="false">
                <span className="rounded-full bg-muted px-3 py-0.5 text-xs text-muted-foreground">
                  {dayLabel(item.at)}
                </span>
              </li>
            ) : null}
            <Bubble item={item} />
          </Fragment>
        );
      })}
    </ul>
  );
}

function Bubble({ item }: { item: ThreadItem }) {
  if (item.side === "system") {
    return (
      <li className="flex justify-center">
        <span className="max-w-[90%] text-center text-xs text-muted-foreground">
          {item.text} · {timeLabel(item.at)}
        </span>
      </li>
    );
  }

  const mine = item.side === "mine";
  return (
    <li className={cn("flex flex-col gap-0.5", mine ? "items-end" : "items-start")}>
      {item.name ? <span className="px-1 text-xs text-muted-foreground">{item.name}</span> : null}
      <div
        className={cn(
          "max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm",
          item.side === "mine" && "rounded-br-sm bg-primary text-primary-foreground",
          item.side === "other" && "rounded-bl-sm border border-border bg-card text-foreground",
          item.side === "note" &&
            "rounded-bl-sm border border-amarelo bg-amarelo/20 text-foreground",
          item.struck && "italic opacity-70",
        )}
      >
        {item.text}
      </div>
      <div className="flex items-center gap-2 px-1 text-xs text-muted-foreground">
        <span>{timeLabel(item.at)}</span>
        {item.status ? <span>{item.status}</span> : null}
        {item.action}
      </div>
    </li>
  );
}
