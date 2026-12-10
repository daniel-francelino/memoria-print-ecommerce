import { describe, expect, it } from "vitest";
import { signInHref } from "@/lib/site/shop/account/account-area";
import { safeReturnTo } from "@/lib/site/shop/account/account-paths";
import { shopTexts } from "@/lib/site/shop/shop-texts";
import { SupportFailure } from "@/lib/site/shop/support/support-outcome";
import {
  SupportThreadMode,
  canCloseSupportTicket,
  groupSupportMessages,
  groupSupportMessagesByDay,
  isSafeSupportUrl,
  isSupportReplyValid,
  mergeSupportPages,
  parseSupportNumberParam,
  supportAuthorLabel,
  supportDayKey,
  supportDayLabel,
  supportFailureMessage,
  supportOrderSubject,
  supportStatusHint,
  supportStatusLabel,
  supportThreadMode,
} from "@/lib/site/shop/support/support-view";
import {
  SUPPORT_BODY_MAX,
  SupportAuthor,
  SupportCategory,
  SupportStatus,
  type SupportMessageView,
  type SupportTicketSummary,
} from "@/lib/site/support/support-types";

const NOW = new Date("2026-12-03T12:00:00.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;

const ticket = (number: number, status: SupportStatus): SupportTicketSummary => ({
  number,
  category: SupportCategory.Other,
  requestKind: null,
  orderNumber: null,
  subject: `Subject ${number}`,
  status,
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-02T10:00:00.000Z",
});

const message = (id: number, author: SupportAuthor, createdAt: string): SupportMessageView => ({
  id: `00000000-0000-4000-8000-${String(id).padStart(12, "0")}`,
  author,
  body: `m${id}`,
  createdAt,
  attachments: [],
});

describe("support status labels", () => {
  it("labels every status in every language", () => {
    for (const texts of Object.values(shopTexts)) {
      for (const status of Object.values(SupportStatus)) {
        expect(supportStatusLabel(texts.support, status).length).toBeGreaterThan(0);
        expect(supportStatusHint(texts.support, status).length).toBeGreaterThan(0);
      }
    }
  });

  it("explains answered and waiting_customer differently", () => {
    const texts = shopTexts.pt.support;
    expect(supportStatusHint(texts, SupportStatus.Answered)).not.toBe(
      supportStatusHint(texts, SupportStatus.WaitingCustomer),
    );
    expect(supportStatusLabel(texts, SupportStatus.WaitingCustomer)).toBe(
      texts.statuses.waitingCustomer,
    );
  });

  it("labels authors", () => {
    const texts = shopTexts.en.support;
    expect(supportAuthorLabel(texts, SupportAuthor.Staff)).toBe(texts.authors.staff);
    expect(supportAuthorLabel(texts, SupportAuthor.Customer)).toBe(texts.authors.customer);
  });
});

describe("mergeSupportPages", () => {
  it("keeps open tickets before closed ones and the server order inside each group", () => {
    const merged = mergeSupportPages([
      { items: [ticket(5, SupportStatus.Open), ticket(4, SupportStatus.Closed)] },
      { items: [ticket(3, SupportStatus.Answered), ticket(2, SupportStatus.Closed)] },
    ]);
    expect(merged.map((item) => item.number)).toEqual([5, 3, 4, 2]);
  });

  it("drops duplicates across pages", () => {
    const merged = mergeSupportPages([
      { items: [ticket(2, SupportStatus.Open)] },
      { items: [ticket(2, SupportStatus.Open), ticket(1, SupportStatus.Open)] },
    ]);
    expect(merged.map((item) => item.number)).toEqual([2, 1]);
  });

  it("handles empty pages", () => {
    expect(mergeSupportPages([])).toEqual([]);
    expect(mergeSupportPages([{ items: [] }])).toEqual([]);
  });
});

describe("groupSupportMessages", () => {
  it("groups consecutive messages from the same author", () => {
    const groups = groupSupportMessages([
      message(1, SupportAuthor.Customer, "2026-12-01T10:00:00.000Z"),
      message(2, SupportAuthor.Customer, "2026-12-01T10:05:00.000Z"),
      message(3, SupportAuthor.Staff, "2026-12-01T11:00:00.000Z"),
      message(4, SupportAuthor.Customer, "2026-12-01T12:00:00.000Z"),
    ]);
    expect(groups.map((group) => [group.author, group.messages.length])).toEqual([
      [SupportAuthor.Customer, 2],
      [SupportAuthor.Staff, 1],
      [SupportAuthor.Customer, 1],
    ]);
  });

  it("orders by time and keeps input order on ties", () => {
    const groups = groupSupportMessages([
      message(2, SupportAuthor.Staff, "2026-12-01T11:00:00.000Z"),
      message(1, SupportAuthor.Customer, "2026-12-01T10:00:00.000Z"),
      message(3, SupportAuthor.Staff, "2026-12-01T11:00:00.000Z"),
    ]);
    expect(groups.flatMap((group) => group.messages.map((item) => item.body))).toEqual([
      "m1",
      "m2",
      "m3",
    ]);
  });

  it("returns no group for no messages", () => {
    expect(groupSupportMessages([])).toEqual([]);
  });
});

const local = (day: number, hour: number, minute = 0): string =>
  new Date(2026, 11, day, hour, minute).toISOString();

describe("groupSupportMessagesByDay", () => {
  it("splits an author run at local midnight and keeps order", () => {
    const days = groupSupportMessagesByDay([
      message(3, SupportAuthor.Customer, local(2, 9)),
      message(1, SupportAuthor.Customer, local(1, 23, 59)),
      message(2, SupportAuthor.Customer, local(2, 0, 0)),
      message(4, SupportAuthor.Staff, local(2, 10)),
    ]);
    expect(days.map((day) => day.dayKey)).toEqual(["2026-12-01", "2026-12-02"]);
    expect(days.map((day) => day.groups.map((group) => group.messages.map((m) => m.body)))).toEqual(
      [[["m1"]], [["m2", "m3"], ["m4"]]],
    );
  });

  it("keeps different authors on the same day in separate groups", () => {
    const days = groupSupportMessagesByDay([
      message(1, SupportAuthor.Customer, local(1, 8)),
      message(2, SupportAuthor.Staff, local(1, 9)),
      message(3, SupportAuthor.Customer, local(1, 10)),
    ]);
    expect(days).toHaveLength(1);
    expect(days[0]?.groups.map((group) => group.author)).toEqual([
      SupportAuthor.Customer,
      SupportAuthor.Staff,
      SupportAuthor.Customer,
    ]);
  });

  it("returns no day for no messages", () => {
    expect(groupSupportMessagesByDay([])).toEqual([]);
  });
});

describe("supportDayLabel", () => {
  const texts = shopTexts.pt.support;
  const now = new Date(2026, 11, 10, 15);
  const format = (value: string | Date) => `D:${supportDayKey(value)}`;

  it("labels today, yesterday and older days", () => {
    expect(supportDayLabel(texts, local(10, 1), now, format)).toBe(texts.today);
    expect(supportDayLabel(texts, local(9, 23, 59), now, format)).toBe(texts.yesterday);
    expect(supportDayLabel(texts, local(8, 12), now, format)).toBe("D:2026-12-08");
  });
});

describe("supportThreadMode", () => {
  const closedAgo = (days: number) => new Date(NOW.getTime() - days * DAY_MS).toISOString();

  it("allows reply on open tickets when the server says so", () => {
    expect(
      supportThreadMode({ status: SupportStatus.Open, closedAt: null, canReply: true }, NOW),
    ).toBe(SupportThreadMode.Reply);
    expect(
      supportThreadMode({ status: SupportStatus.Answered, closedAt: null, canReply: false }, NOW),
    ).toBe(SupportThreadMode.Unavailable);
  });

  it("offers reopen by reply within 30 days of closing", () => {
    expect(
      supportThreadMode(
        { status: SupportStatus.Closed, closedAt: closedAgo(29), canReply: true },
        NOW,
      ),
    ).toBe(SupportThreadMode.ReopenByReply);
  });

  it("reports expiry after 30 days even if canReply is true", () => {
    expect(
      supportThreadMode(
        { status: SupportStatus.Closed, closedAt: closedAgo(31), canReply: true },
        NOW,
      ),
    ).toBe(SupportThreadMode.Expired);
  });

  it("never shows the form when the server denies reply", () => {
    expect(
      supportThreadMode(
        { status: SupportStatus.Closed, closedAt: closedAgo(2), canReply: false },
        NOW,
      ),
    ).toBe(SupportThreadMode.Unavailable);
  });

  it("only lets non-closed tickets be closed", () => {
    expect(canCloseSupportTicket(SupportStatus.Closed)).toBe(false);
    expect(canCloseSupportTicket(SupportStatus.Answered)).toBe(true);
  });
});

describe("reply validation", () => {
  it("rejects empty and whitespace-only bodies", () => {
    expect(isSupportReplyValid("")).toBe(false);
    expect(isSupportReplyValid("  \n\t ")).toBe(false);
  });

  it("accepts text up to the limit and rejects beyond it", () => {
    expect(isSupportReplyValid("Olá")).toBe(true);
    expect(isSupportReplyValid("a".repeat(SUPPORT_BODY_MAX))).toBe(true);
    expect(isSupportReplyValid("a".repeat(SUPPORT_BODY_MAX + 1))).toBe(false);
  });
});

describe("supportFailureMessage", () => {
  it("maps every failure to a non-empty message and falls back to generic", () => {
    const texts = shopTexts.pt.support;
    for (const reason of Object.values(SupportFailure)) {
      expect(supportFailureMessage(texts, reason).length).toBeGreaterThan(0);
    }
    expect(supportFailureMessage(texts, SupportFailure.Unavailable)).toBe(texts.errors.generic);
    expect(supportFailureMessage(texts, SupportFailure.Expired)).toBe(texts.expired);
  });
});

describe("url and number guards", () => {
  it("accepts https and http only on local hosts", () => {
    expect(isSafeSupportUrl("https://example.test/a.png?token=1")).toBe(true);
    expect(isSafeSupportUrl("http://example.test/a.png")).toBe(false);
    expect(isSafeSupportUrl("http://localhost:3000/a.png")).toBe(true);
    expect(isSafeSupportUrl("http://127.0.0.1:9000/a.png")).toBe(true);
    expect(isSafeSupportUrl("//example.test/a.png")).toBe(false);
    expect(isSafeSupportUrl("/a.png")).toBe(false);
    expect(isSafeSupportUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeSupportUrl("data:text/html,x")).toBe(false);
    expect(isSafeSupportUrl("not a url")).toBe(false);
  });

  it("parses positive integer ticket numbers only", () => {
    expect(parseSupportNumberParam("12")).toBe(12);
    expect(parseSupportNumberParam("0")).toBeNull();
    expect(parseSupportNumberParam("-1")).toBeNull();
    expect(parseSupportNumberParam("1.5")).toBeNull();
    expect(parseSupportNumberParam("abc")).toBeNull();
    expect(parseSupportNumberParam("12345678901")).toBeNull();
  });
});

describe("e-mail link return path", () => {
  it("keeps the ticket path through sign-in", () => {
    expect(safeReturnTo("/pt/conta/apoio/12")).toBe("/pt/conta/apoio/12");
    expect(signInHref("pt", "/pt/conta/apoio/12")).toBe(
      `/pt/conta/entrar?returnTo=${encodeURIComponent("/pt/conta/apoio/12")}`,
    );
  });

  it("builds the order subject", () => {
    expect(supportOrderSubject(shopTexts.pt.support, "MP-1")).toContain("MP-1");
  });
});
