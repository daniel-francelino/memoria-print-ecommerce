import type { ValueOf } from "@/lib/shared/enums";

export const NotificationSeverity = {
  Info: "info",
  Warning: "warning",
  Urgent: "urgent",
} as const;
export type NotificationSeverity = ValueOf<typeof NotificationSeverity>;
export const NotificationFilter = {
  All: "all",
  Unread: "unread",
  Snoozed: "snoozed",
} as const;
export type NotificationFilter = ValueOf<typeof NotificationFilter>;

export type NotificationItem = {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  link: string | null;
  severity: NotificationSeverity;
  status: "active" | "resolved";
  readAt: string | null;
  snoozedUntil: string | null;
  createdAt: string;
};

/** A kind the current user can receive, with their own settings applied. */
export type NotificationPreference = {
  kind: string;
  title: string;
  schedulable: boolean;
  defaultLeadDays: number[] | null;
  enabled: boolean;
  leadDays: number[] | null;
};

export type NotificationSummary = {
  unread: number;
  items: NotificationItem[];
};

export type NotificationPage = {
  items: NotificationItem[];
  total: number;
};

/** Unread = still active, never read and not currently snoozed. */
export const isUnread = (item: NotificationItem, now = Date.now()) =>
  item.status === "active" &&
  !item.readAt &&
  (!item.snoozedUntil || new Date(item.snoozedUntil).getTime() <= now);
