import {
  SupportAuthor,
  SupportCategory,
  SupportStatus,
  isSupportReopenable,
  supportBodyField,
  type SupportMessageView,
  type SupportTicketSummary,
} from "@/lib/site/support/support-types";
import { SupportFailure } from "@/lib/site/shop/support/support-outcome";
import type { ShopTexts } from "@/lib/site/shop/shop-texts";

type Texts = ShopTexts["support"];

export const SupportThreadMode = {
  Reply: "reply",
  ReopenByReply: "reopen_by_reply",
  Expired: "expired",
  Unavailable: "unavailable",
} as const;
export type SupportThreadMode = (typeof SupportThreadMode)[keyof typeof SupportThreadMode];

export type SupportMessageGroup = { author: SupportAuthor; messages: SupportMessageView[] };

export const supportStatusLabel = (texts: Texts, status: SupportStatus): string =>
  ({
    [SupportStatus.Open]: texts.statuses.open,
    [SupportStatus.Answered]: texts.statuses.answered,
    [SupportStatus.WaitingCustomer]: texts.statuses.waitingCustomer,
    [SupportStatus.Closed]: texts.statuses.closed,
  })[status];

export const supportStatusHint = (texts: Texts, status: SupportStatus): string =>
  ({
    [SupportStatus.Open]: texts.statusHints.open,
    [SupportStatus.Answered]: texts.statusHints.answered,
    [SupportStatus.WaitingCustomer]: texts.statusHints.waitingCustomer,
    [SupportStatus.Closed]: texts.statusHints.closed,
  })[status];

export const supportAuthorLabel = (texts: Texts, author: SupportAuthor): string =>
  author === SupportAuthor.Staff ? texts.authors.staff : texts.authors.customer;

export const mergeSupportPages = (
  pages: readonly { items: readonly SupportTicketSummary[] }[],
): SupportTicketSummary[] => {
  const seen = new Set<number>();
  const merged: SupportTicketSummary[] = [];
  for (const page of pages) {
    for (const item of page.items) {
      if (seen.has(item.number)) continue;
      seen.add(item.number);
      merged.push(item);
    }
  }
  return [
    ...merged.filter((item) => item.status !== SupportStatus.Closed),
    ...merged.filter((item) => item.status === SupportStatus.Closed),
  ];
};

export const groupSupportMessages = (
  messages: readonly SupportMessageView[],
): SupportMessageGroup[] => {
  const ordered = messages
    .map((message, index) => ({ message, index }))
    .sort(
      (a, b) =>
        new Date(a.message.createdAt).getTime() - new Date(b.message.createdAt).getTime() ||
        a.index - b.index,
    )
    .map((entry) => entry.message);
  const groups: SupportMessageGroup[] = [];
  for (const message of ordered) {
    const last = groups[groups.length - 1];
    if (last && last.author === message.author) last.messages.push(message);
    else groups.push({ author: message.author, messages: [message] });
  }
  return groups;
};

export type SupportDayGroup = { dayKey: string; groups: SupportMessageGroup[] };
type DraftGroup = SupportMessageGroup & { source: SupportMessageGroup };
type DraftDay = { dayKey: string; groups: DraftGroup[] };

const pad = (value: number): string => String(value).padStart(2, "0");

export const supportDayKey = (value: string | Date): string => {
  const date = new Date(value);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

export const groupSupportMessagesByDay = (
  messages: readonly SupportMessageView[],
): SupportDayGroup[] => {
  const days: DraftDay[] = [];
  for (const group of groupSupportMessages(messages)) {
    for (const message of group.messages) {
      const dayKey = supportDayKey(message.createdAt);
      const lastDay = days[days.length - 1];
      const day = lastDay && lastDay.dayKey === dayKey ? lastDay : { dayKey, groups: [] };
      if (day !== lastDay) days.push(day);
      const lastGroup = day.groups[day.groups.length - 1];
      const target = lastGroup && lastGroup.source === group ? lastGroup : null;
      if (target) target.messages.push(message);
      else day.groups.push({ author: group.author, messages: [message], source: group });
    }
  }
  return days.map((day) => ({
    dayKey: day.dayKey,
    groups: day.groups.map(({ author, messages: items }) => ({ author, messages: items })),
  }));
};

export const supportDayLabel = (
  texts: Texts,
  value: string | Date,
  now: Date,
  formatDay: (value: string | Date) => string,
): string => {
  const key = supportDayKey(value);
  if (key === supportDayKey(now)) return texts.today;
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (key === supportDayKey(yesterday)) return texts.yesterday;
  return formatDay(value);
};

export const supportThreadMode = (
  ticket: { status: SupportStatus; closedAt: string | null; canReply: boolean },
  now: Date,
): SupportThreadMode => {
  if (ticket.status !== SupportStatus.Closed) {
    return ticket.canReply ? SupportThreadMode.Reply : SupportThreadMode.Unavailable;
  }
  if (!ticket.closedAt) {
    return ticket.canReply ? SupportThreadMode.ReopenByReply : SupportThreadMode.Unavailable;
  }
  if (!isSupportReopenable(new Date(ticket.closedAt), now)) return SupportThreadMode.Expired;
  return ticket.canReply ? SupportThreadMode.ReopenByReply : SupportThreadMode.Unavailable;
};

export const canCloseSupportTicket = (status: SupportStatus): boolean =>
  status !== SupportStatus.Closed;

export const isSupportReplyValid = (body: string): boolean =>
  supportBodyField.safeParse(body).success;

export const supportFailureMessage = (texts: Texts, reason: SupportFailure): string => {
  const byReason: Partial<Record<SupportFailure, string>> = {
    [SupportFailure.NotFound]: texts.notFoundBody,
    [SupportFailure.Limit]: texts.errors.limit,
    [SupportFailure.RateLimited]: texts.errors.rateLimited,
    [SupportFailure.Expired]: texts.expired,
    [SupportFailure.MessageLimit]: texts.messageLimit,
    [SupportFailure.AttachmentLimit]: texts.attachmentLimit,
    [SupportFailure.AttachmentMime]: texts.errors.attachmentMime,
    [SupportFailure.AttachmentSize]: texts.errors.attachmentSize,
    [SupportFailure.AttachmentCount]: texts.errors.attachmentCount,
    [SupportFailure.AttachmentUnavailable]: texts.errors.attachmentUnavailable,
  };
  return byReason[reason] ?? texts.errors.generic;
};

const HTTPS_PROTOCOL = "https:";
const HTTP_PROTOCOL = "http:";
const LOCAL_HOSTS: readonly string[] = ["localhost", "127.0.0.1"];

export const isSafeSupportUrl = (value: string): boolean => {
  try {
    const url = new URL(value);
    if (url.protocol === HTTPS_PROTOCOL) return true;
    return url.protocol === HTTP_PROTOCOL && LOCAL_HOSTS.includes(url.hostname);
  } catch {
    return false;
  }
};

export const parseSupportNumberParam = (value: string): number | null => {
  if (!/^[1-9]\d{0,9}$/.test(value)) return null;
  return Number(value);
};

const ORDER_NUMBER_TOKEN = "{number}";

export const supportOrderSubject = (texts: Texts, orderNumber: string): string =>
  texts.orderSubject.replace(ORDER_NUMBER_TOKEN, orderNumber);

export const supportCategoryLabel = (texts: Texts, category: SupportCategory): string =>
  ({
    [SupportCategory.Order]: texts.categories.order,
    [SupportCategory.DataRequest]: texts.categories.dataRequest,
    [SupportCategory.Other]: texts.categories.other,
  })[category];
