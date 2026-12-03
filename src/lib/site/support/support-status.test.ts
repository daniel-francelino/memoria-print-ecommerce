import { describe, expect, it } from "vitest";
import {
  canSetSupportStatus,
  customerReplyStatus,
  isSupportStateConsistent,
  staffReplyStatus,
  supportStatusAfterClose,
} from "./support-status";
import { SUPPORT_REOPEN_WINDOW_DAYS, SupportAuthor, SupportStatus } from "./support-types";

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date("2027-03-01T12:00:00Z");
const closedDaysAgo = (days: number) => new Date(NOW.getTime() - days * DAY);

describe("support status machine", () => {
  it("staff reply answers, or waits for the customer when information is needed", () => {
    expect(staffReplyStatus(SupportStatus.Open, false)).toBe(SupportStatus.Answered);
    expect(staffReplyStatus(SupportStatus.Open, true)).toBe(SupportStatus.WaitingCustomer);
    expect(staffReplyStatus(SupportStatus.WaitingCustomer, false)).toBe(SupportStatus.Answered);
    expect(staffReplyStatus(SupportStatus.Answered, true)).toBe(SupportStatus.WaitingCustomer);
  });

  it("staff cannot reply to a closed ticket", () => {
    expect(staffReplyStatus(SupportStatus.Closed, false)).toBeNull();
    expect(staffReplyStatus(SupportStatus.Closed, true)).toBeNull();
  });

  it("a customer reply puts any non-closed ticket back to open", () => {
    for (const status of [
      SupportStatus.Open,
      SupportStatus.Answered,
      SupportStatus.WaitingCustomer,
    ]) {
      expect(customerReplyStatus(status, null, NOW)).toBe(SupportStatus.Open);
    }
  });

  it("a customer reopens a closed ticket only inside the window", () => {
    expect(customerReplyStatus(SupportStatus.Closed, closedDaysAgo(1), NOW)).toBe(
      SupportStatus.Open,
    );
    expect(
      customerReplyStatus(SupportStatus.Closed, closedDaysAgo(SUPPORT_REOPEN_WINDOW_DAYS - 1), NOW),
    ).toBe(SupportStatus.Open);
    expect(
      customerReplyStatus(SupportStatus.Closed, closedDaysAgo(SUPPORT_REOPEN_WINDOW_DAYS), NOW),
    ).toBeNull();
    expect(customerReplyStatus(SupportStatus.Closed, null, NOW)).toBeNull();
  });

  it("staff reopen has no window but only goes to open", () => {
    expect(canSetSupportStatus(SupportStatus.Closed, SupportStatus.Open)).toBe(true);
    expect(canSetSupportStatus(SupportStatus.Closed, SupportStatus.Answered)).toBe(false);
    expect(canSetSupportStatus(SupportStatus.Closed, SupportStatus.WaitingCustomer)).toBe(false);
  });

  it("allows moves between non-closed statuses and closing, never to the same status", () => {
    expect(canSetSupportStatus(SupportStatus.Open, SupportStatus.WaitingCustomer)).toBe(true);
    expect(canSetSupportStatus(SupportStatus.Answered, SupportStatus.Open)).toBe(true);
    expect(canSetSupportStatus(SupportStatus.Answered, SupportStatus.Closed)).toBe(true);
    for (const status of Object.values(SupportStatus)) {
      expect(canSetSupportStatus(status, status)).toBe(false);
    }
  });

  it("closing is idempotent for the customer and rejected for staff", () => {
    expect(supportStatusAfterClose(SupportStatus.Open, SupportAuthor.Customer)).toBe(
      SupportStatus.Closed,
    );
    expect(supportStatusAfterClose(SupportStatus.Open, SupportAuthor.Staff)).toBe(
      SupportStatus.Closed,
    );
    expect(supportStatusAfterClose(SupportStatus.Closed, SupportAuthor.Customer)).toBe(
      SupportStatus.Closed,
    );
    expect(supportStatusAfterClose(SupportStatus.Closed, SupportAuthor.Staff)).toBeNull();
  });

  it("keeps status closed exactly when closed_at is set", () => {
    expect(isSupportStateConsistent(SupportStatus.Closed, NOW)).toBe(true);
    expect(isSupportStateConsistent(SupportStatus.Open, null)).toBe(true);
    expect(isSupportStateConsistent(SupportStatus.Closed, null)).toBe(false);
    expect(isSupportStateConsistent(SupportStatus.Answered, NOW)).toBe(false);
  });
});
