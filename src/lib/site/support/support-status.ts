import { isSupportReopenable, SupportAuthor, SupportStatus } from "./support-types";

const CLOSED_STATUS = SupportStatus.Closed;

export const staffReplyStatus = (
  current: SupportStatus,
  needsInfo: boolean,
): SupportStatus | null =>
  current === CLOSED_STATUS
    ? null
    : needsInfo
      ? SupportStatus.WaitingCustomer
      : SupportStatus.Answered;

export const customerReplyStatus = (
  current: SupportStatus,
  closedAt: Date | null,
  now: Date,
): SupportStatus | null => {
  if (current !== CLOSED_STATUS) return SupportStatus.Open;
  return closedAt && isSupportReopenable(closedAt, now) ? SupportStatus.Open : null;
};

export const canSetSupportStatus = (from: SupportStatus, to: SupportStatus): boolean =>
  from !== to && (from !== CLOSED_STATUS || to === SupportStatus.Open);

export const isSupportStateConsistent = (status: SupportStatus, closedAt: Date | null): boolean =>
  (status === CLOSED_STATUS) === (closedAt !== null);

export const supportStatusAfterClose = (
  current: SupportStatus,
  actor: SupportAuthor,
): SupportStatus | null => {
  if (current === CLOSED_STATUS) return actor === SupportAuthor.Customer ? CLOSED_STATUS : null;
  return CLOSED_STATUS;
};
