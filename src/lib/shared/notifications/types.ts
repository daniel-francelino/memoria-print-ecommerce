import type { ValueOf } from "@/lib/shared/enums";

export const NotificationKind = {
  AccessRequested: "access.requested",
  OrderDueSoon: "order.due_soon",
  OrderOverdue: "order.overdue",
  OrderApprovalPending: "order.approval_pending",
  PaymentOverdue: "payment.overdue",
  SupplyArriving: "supply.arriving",
  SupplyLate: "supply.late",
  StockLow: "stock.low",
  FairUpcoming: "fair.upcoming",
  FairPackingPending: "fair.packing_pending",
  CalendarReminder: "calendar.reminder",
  DataBackupDue: "data.backup_due",
  SitePublished: "site.published",
  SiteLeaving: "site.leaving",
  PosSessionOpenLong: "pos.session_open_long",
  SiteCustomRequest: "site.custom_request",
  OrderCustomerMessage: "order.customer_message",
  OrderCustomerResponse: "order.customer_response",
  OrderCustomerUpload: "order.customer_upload",
  PaymentException: "payment.exception",
  JobDead: "job.dead",
  PodUnsent: "pod.unsent",
} as const;
export type NotificationKind = ValueOf<typeof NotificationKind>;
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

export const isUnread = (item: NotificationItem, now = Date.now()) =>
  item.status === "active" &&
  !item.readAt &&
  (!item.snoozedUntil || new Date(item.snoozedUntil).getTime() <= now);
