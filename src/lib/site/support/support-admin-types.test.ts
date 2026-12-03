import { describe, expect, it } from "vitest";
import {
  SUPPORT_ADMIN_PAGE_SIZE,
  SUPPORT_ADMIN_PAGE_SIZE_MAX,
  supportAdminAssignSchema,
  supportAdminCountsOutputSchema,
  supportAdminListSchema,
  supportAdminNoteSchema,
  supportAdminReplySchema,
  supportAdminSetStatusSchema,
  supportAdminVersionedSchema,
} from "./support-admin-types";
import { SUPPORT_BODY_MAX, SUPPORT_NOTE_MAX } from "./support-types";

const UUID = "0b8f5d3e-7a41-4c2e-9d57-2f6a1c3b4e5d";

describe("support admin list schema", () => {
  it("applies the defaults", () => {
    expect(supportAdminListSchema.parse({})).toEqual({
      assigned: "any",
      order: "priority",
      page: 1,
      pageSize: SUPPORT_ADMIN_PAGE_SIZE,
    });
  });

  it("accepts the filters", () => {
    const parsed = supportAdminListSchema.parse({
      status: "open",
      category: "data_request",
      assigned: "me",
      query: "  1042 ",
      order: "oldest",
      page: 2,
      pageSize: 50,
    });
    expect(parsed.query).toBe("1042");
    expect(parsed.assigned).toBe("me");
  });

  it("rejects unknown keys, values and oversize pages or queries", () => {
    expect(supportAdminListSchema.safeParse({ extra: 1 }).success).toBe(false);
    expect(supportAdminListSchema.safeParse({ status: "pending" }).success).toBe(false);
    expect(supportAdminListSchema.safeParse({ assigned: "other" }).success).toBe(false);
    expect(supportAdminListSchema.safeParse({ order: "random" }).success).toBe(false);
    expect(supportAdminListSchema.safeParse({ page: 0 }).success).toBe(false);
    expect(
      supportAdminListSchema.safeParse({ pageSize: SUPPORT_ADMIN_PAGE_SIZE_MAX + 1 }).success,
    ).toBe(false);
    expect(supportAdminListSchema.safeParse({ query: "x".repeat(101) }).success).toBe(false);
  });
});

describe("support admin reply schema", () => {
  const base = { number: 7, body: "  Olá  ", version: 3 };

  it("normalizes the body and defaults needsInfo and attachments", () => {
    const parsed = supportAdminReplySchema.parse(base);
    expect(parsed.body).toBe("Olá");
    expect(parsed.needsInfo).toBe(false);
    expect(parsed.attachments).toEqual([]);
  });

  it("rejects an empty or oversize body, a bad version and unknown keys", () => {
    expect(supportAdminReplySchema.safeParse({ ...base, body: "   " }).success).toBe(false);
    expect(
      supportAdminReplySchema.safeParse({ ...base, body: "a".repeat(SUPPORT_BODY_MAX + 1) })
        .success,
    ).toBe(false);
    expect(supportAdminReplySchema.safeParse({ ...base, version: 0 }).success).toBe(false);
    expect(supportAdminReplySchema.safeParse({ ...base, version: 1.5 }).success).toBe(false);
    expect(supportAdminReplySchema.safeParse({ ...base, number: 0 }).success).toBe(false);
    expect(supportAdminReplySchema.safeParse({ ...base, ticketId: UUID }).success).toBe(false);
  });

  it("validates attachments like the customer side", () => {
    const item = { path: `support/${UUID}.png`, mime: "image/png", size: 1000 };
    expect(supportAdminReplySchema.safeParse({ ...base, attachments: [item] }).success).toBe(true);
    expect(
      supportAdminReplySchema.safeParse({
        ...base,
        attachments: [{ ...item, mime: "image/jpeg" }],
      }).success,
    ).toBe(false);
    expect(supportAdminReplySchema.safeParse({ ...base, attachments: [item, item] }).success).toBe(
      false,
    );
  });
});

describe("support admin note, assign and status schemas", () => {
  it("limits the note length", () => {
    expect(supportAdminNoteSchema.safeParse({ number: 1, body: "ok" }).success).toBe(true);
    expect(supportAdminNoteSchema.safeParse({ number: 1, body: " " }).success).toBe(false);
    expect(
      supportAdminNoteSchema.safeParse({ number: 1, body: "a".repeat(SUPPORT_NOTE_MAX + 1) })
        .success,
    ).toBe(false);
  });

  it("accepts a nullable uuid assignee only", () => {
    expect(supportAdminAssignSchema.safeParse({ number: 1, assigneeId: null }).success).toBe(true);
    expect(supportAdminAssignSchema.safeParse({ number: 1, assigneeId: UUID }).success).toBe(true);
    expect(supportAdminAssignSchema.safeParse({ number: 1, assigneeId: "me" }).success).toBe(false);
    expect(supportAdminAssignSchema.safeParse({ number: 1 }).success).toBe(false);
  });

  it("requires a known status and a version", () => {
    expect(
      supportAdminSetStatusSchema.safeParse({ number: 1, status: "closed", version: 2 }).success,
    ).toBe(true);
    expect(
      supportAdminSetStatusSchema.safeParse({ number: 1, status: "done", version: 2 }).success,
    ).toBe(false);
    expect(supportAdminSetStatusSchema.safeParse({ number: 1, status: "open" }).success).toBe(
      false,
    );
    expect(supportAdminVersionedSchema.safeParse({ number: 1, version: 1 }).success).toBe(true);
    expect(supportAdminVersionedSchema.safeParse({ number: 1 }).success).toBe(false);
  });
});

describe("support admin counts output", () => {
  it("coerces numeric strings", () => {
    const parsed = supportAdminCountsOutputSchema.parse([
      { status: "open", total: "3", data_requests: 1, unassigned: "2" },
    ]);
    expect(parsed[0]?.total).toBe(3);
  });
});
