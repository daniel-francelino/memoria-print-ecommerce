import {
  SupportRpcStatus,
  type SupportMessageView,
  type SupportTicketSummary,
} from "@/lib/site/support/support-types";

export const SupportFailure = {
  SignedOut: "signed_out",
  Invalid: "invalid",
  NotFound: "not_found",
  Limit: "limit",
  MessageLimit: "message_limit",
  AttachmentLimit: "attachment_limit",
  Expired: "expired",
  RateLimited: "rate_limited",
  AttachmentMime: "attachment_mime",
  AttachmentSize: "attachment_size",
  AttachmentCount: "attachment_count",
  AttachmentUnavailable: "attachment_unavailable",
  Unavailable: "unavailable",
} as const;
export type SupportFailure = (typeof SupportFailure)[keyof typeof SupportFailure];

export const SUPPORT_FAILURE_BY_STATUS: Readonly<Record<string, SupportFailure>> = {
  [SupportRpcStatus.None]: SupportFailure.SignedOut,
  [SupportRpcStatus.Invalid]: SupportFailure.Invalid,
  [SupportRpcStatus.NotFound]: SupportFailure.NotFound,
  [SupportRpcStatus.Limit]: SupportFailure.Limit,
  [SupportRpcStatus.MessageLimit]: SupportFailure.MessageLimit,
  [SupportRpcStatus.AttachmentLimit]: SupportFailure.AttachmentLimit,
  [SupportRpcStatus.Expired]: SupportFailure.Expired,
};

export const supportFailureOfStatus = (status: string): SupportFailure =>
  SUPPORT_FAILURE_BY_STATUS[status] ?? SupportFailure.Unavailable;

export type SupportFailed = { ok: false; reason: SupportFailure };

export type SupportCreateOutcome = { ok: true; number: number | null } | SupportFailed;
export type SupportDoneOutcome = { ok: true } | SupportFailed;
export type SupportListOutcome =
  { ok: true; items: SupportTicketSummary[]; next: string | null } | SupportFailed;
export type SupportTicketView = SupportTicketSummary & {
  closedAt: string | null;
  canReply: boolean;
  messages: SupportMessageView[];
};
export type SupportGetOutcome = { ok: true; ticket: SupportTicketView } | SupportFailed;
export type SupportAttachmentUrlOutcome =
  { ok: true; url: string; mime: string; name: string | null } | SupportFailed;

export const SupportFormField = {
  Website: "website",
  Category: "category",
  RequestKind: "requestKind",
  OrderNumber: "orderNumber",
  Subject: "subject",
  Body: "body",
  Number: "number",
  Files: "files",
} as const;
