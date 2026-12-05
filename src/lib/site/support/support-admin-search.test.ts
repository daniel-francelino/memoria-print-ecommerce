import { describe, expect, it } from "vitest";
import {
  isSupportReplyAllowed,
  parseSupportInboxSearch,
  parseSupportTicketNumber,
} from "./support-admin-search";
import { SUPPORT_ADMIN_QUERY_MAX } from "./support-admin-types";
import { SupportStatus } from "./support-types";

describe("parseSupportInboxSearch", () => {
  it("keeps only known values", () => {
    expect(
      parseSupportInboxSearch({
        status: "open",
        category: "data_request",
        assigned: "me",
        order: "oldest",
        q: " 42 ",
        page: "3",
      }),
    ).toEqual({
      status: "open",
      category: "data_request",
      assigned: "me",
      order: "oldest",
      q: "42",
      page: 3,
    });
  });

  it("drops unknown values and defaults", () => {
    expect(
      parseSupportInboxSearch({
        status: "x",
        category: 1,
        assigned: "any",
        order: "priority",
        q: "   ",
        page: "1",
      }),
    ).toEqual({});
    expect(parseSupportInboxSearch({ page: "abc" })).toEqual({});
    expect(parseSupportInboxSearch({ page: "2.5" })).toEqual({});
  });

  it("caps the query length", () => {
    const result = parseSupportInboxSearch({ q: "a".repeat(SUPPORT_ADMIN_QUERY_MAX + 20) });
    expect(result.q).toHaveLength(SUPPORT_ADMIN_QUERY_MAX);
  });
});

describe("parseSupportTicketNumber", () => {
  it("accepts positive integers", () => {
    expect(parseSupportTicketNumber("1")).toBe(1);
    expect(parseSupportTicketNumber("1042")).toBe(1042);
  });

  it("rejects anything else", () => {
    for (const raw of ["0", "-1", "01", "1.5", "abc", "", "1e3", "9".repeat(20)])
      expect(parseSupportTicketNumber(raw)).toBeNull();
  });
});

describe("isSupportReplyAllowed", () => {
  it("blocks only closed tickets", () => {
    expect(isSupportReplyAllowed(SupportStatus.Closed)).toBe(false);
    expect(isSupportReplyAllowed(SupportStatus.Open)).toBe(true);
    expect(isSupportReplyAllowed(SupportStatus.WaitingCustomer)).toBe(true);
  });
});
