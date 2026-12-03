import { describe, expect, it } from "vitest";
import {
  SUPPORT_ATTACHMENT_MAX_BYTES,
  SUPPORT_ATTACHMENT_MAX_COUNT,
  SUPPORT_BODY_MAX,
  SUPPORT_REOPEN_WINDOW_DAYS,
  SUPPORT_SUBJECT_MAX,
  SupportCategory,
  SupportMessage,
  SupportMime,
  SupportRequestKind,
  SupportRpcStatus,
  closeSupportTicketSchema,
  createSupportTicketSchema,
  isSupportReopenable,
  listSupportTicketsSchema,
  normalizeSupportText,
  replySupportTicketSchema,
  supportAttachmentPath,
  supportAttachmentPathMatchesMime,
  supportAttachmentSchema,
  supportCreateAnswerSchema,
  supportGetAnswerSchema,
  supportListAnswerSchema,
} from "./support-types";

const UUID = "0b9c1d52-6a54-4f0c-9d0e-3f1f0d2a7b11";
const OTHER_UUID = "1b9c1d52-6a54-4f0c-9d0e-3f1f0d2a7b12";
const attachment = {
  path: `support/${UUID}.png`,
  mime: SupportMime.Png,
  size: 1024,
};
const base = { category: SupportCategory.Other, subject: "Ajuda", body: "Preciso de ajuda" };

const messagesOf = (result: { success: boolean; error?: { issues: { message: string }[] } }) =>
  result.error?.issues.map((issue) => issue.message) ?? [];

describe("normalizeSupportText", () => {
  it("normalizes newlines, drops control characters and trims", () => {
    expect(normalizeSupportText("  a\r\nb\rc\u0000\u0007d\te\u007f  ")).toBe("a\nb\ncd\te");
  });
});

describe("createSupportTicketSchema", () => {
  it("accepts a plain ticket and defaults attachments and honeypot", () => {
    const parsed = createSupportTicketSchema.parse(base);
    expect(parsed.attachments).toEqual([]);
    expect(parsed.website).toBe("");
  });

  it("normalizes subject to one line and body to plain text", () => {
    const parsed = createSupportTicketSchema.parse({
      ...base,
      subject: "  Duas\nlinhas  ",
      body: "a\r\nb",
    });
    expect(parsed.subject).toBe("Duas linhas");
    expect(parsed.body).toBe("a\nb");
  });

  it("enforces subject and body bounds", () => {
    expect(createSupportTicketSchema.safeParse({ ...base, subject: "ab" }).success).toBe(false);
    expect(
      createSupportTicketSchema.safeParse({ ...base, subject: "a".repeat(SUPPORT_SUBJECT_MAX + 1) })
        .success,
    ).toBe(false);
    expect(createSupportTicketSchema.safeParse({ ...base, body: "   " }).success).toBe(false);
    expect(
      createSupportTicketSchema.safeParse({ ...base, body: "a".repeat(SUPPORT_BODY_MAX) }).success,
    ).toBe(true);
    expect(
      createSupportTicketSchema.safeParse({ ...base, body: "a".repeat(SUPPORT_BODY_MAX + 1) })
        .success,
    ).toBe(false);
  });

  it("requires a request kind only for data requests", () => {
    const missing = createSupportTicketSchema.safeParse({
      ...base,
      category: SupportCategory.DataRequest,
    });
    expect(messagesOf(missing)).toContain(SupportMessage.KindRequired);
    const extra = createSupportTicketSchema.safeParse({
      ...base,
      requestKind: SupportRequestKind.Access,
    });
    expect(messagesOf(extra)).toContain(SupportMessage.KindNotAllowed);
    expect(
      createSupportTicketSchema.safeParse({
        ...base,
        category: SupportCategory.DataRequest,
        requestKind: SupportRequestKind.Erasure,
      }).success,
    ).toBe(true);
  });

  it("rejects unknown keys such as an account id", () => {
    expect(createSupportTicketSchema.safeParse({ ...base, accountId: UUID }).success).toBe(false);
  });

  it("limits attachments to three distinct paths", () => {
    const four = Array.from({ length: SUPPORT_ATTACHMENT_MAX_COUNT + 1 }, (_, index) => ({
      ...attachment,
      path: `support/${UUID.slice(0, -1)}${index}.png`,
    }));
    expect(
      messagesOf(createSupportTicketSchema.safeParse({ ...base, attachments: four })),
    ).toContain(SupportMessage.AttachmentCount);
    expect(
      createSupportTicketSchema.safeParse({ ...base, attachments: [attachment, attachment] })
        .success,
    ).toBe(false);
    expect(
      createSupportTicketSchema.safeParse({
        ...base,
        attachments: [attachment, { ...attachment, path: `support/${OTHER_UUID}.png` }],
      }).success,
    ).toBe(true);
  });

  it("rejects an order number with markup", () => {
    expect(createSupportTicketSchema.safeParse({ ...base, orderNumber: "<script>" }).success).toBe(
      false,
    );
    expect(
      createSupportTicketSchema.safeParse({ ...base, orderNumber: "OS-2027-0001" }).success,
    ).toBe(true);
  });
});

describe("hidden characters", () => {
  it.each(["‮", "​", "⁦", "﻿"])("rejects %j in subject and file name", (char) => {
    expect(createSupportTicketSchema.safeParse({ ...base, subject: `Ajuda${char}x` }).success).toBe(
      false,
    );
    expect(supportAttachmentSchema.safeParse({ ...attachment, name: `a${char}.png` }).success).toBe(
      false,
    );
  });
});

describe("supportAttachmentSchema", () => {
  it.each([
    { ...attachment, mime: "image/gif" },
    { ...attachment, mime: "application/pdf", path: `support/${UUID}.pdf` },
    { ...attachment, size: 0 },
    { ...attachment, size: SUPPORT_ATTACHMENT_MAX_BYTES + 1 },
    { ...attachment, size: 1.5 },
    { ...attachment, path: `orders/${UUID}.png` },
    { ...attachment, path: `support/../${UUID}.png` },
    { ...attachment, path: `support/${UUID}.jpg` },
    { ...attachment, name: "" },
    { ...attachment, extra: 1 },
  ])("rejects %j", (input) => {
    expect(supportAttachmentSchema.safeParse(input).success).toBe(false);
  });

  it("accepts the three image types at the size limit", () => {
    for (const [mime, extension] of [
      [SupportMime.Jpeg, "jpg"],
      [SupportMime.Png, "png"],
      [SupportMime.Webp, "webp"],
    ] as const) {
      expect(
        supportAttachmentSchema.safeParse({
          path: `support/${UUID}.${extension}`,
          mime,
          size: SUPPORT_ATTACHMENT_MAX_BYTES,
          name: "foto.png",
        }).success,
      ).toBe(true);
    }
  });
});

describe("attachment path convention", () => {
  it("builds support/<uuid>.<ext> and matches it to the mime", () => {
    const path = supportAttachmentPath(UUID, SupportMime.Webp);
    expect(path).toBe(`support/${UUID}.webp`);
    expect(supportAttachmentPathMatchesMime(path, SupportMime.Webp)).toBe(true);
    expect(supportAttachmentPathMatchesMime(path, SupportMime.Png)).toBe(false);
  });
});

describe("other input schemas", () => {
  it("reply needs a positive integer number and a body", () => {
    expect(replySupportTicketSchema.safeParse({ number: 12, body: "ok" }).success).toBe(true);
    expect(replySupportTicketSchema.safeParse({ number: 0, body: "ok" }).success).toBe(false);
    expect(replySupportTicketSchema.safeParse({ number: 1.2, body: "ok" }).success).toBe(false);
    expect(replySupportTicketSchema.safeParse({ number: 1, body: "" }).success).toBe(false);
  });

  it("close is strict", () => {
    expect(closeSupportTicketSchema.safeParse({ number: 3 }).success).toBe(true);
    expect(closeSupportTicketSchema.safeParse({ number: 3, status: "open" }).success).toBe(false);
  });

  it("list accepts only a well formed cursor", () => {
    const cursor = `0|2027-01-01T12:00:00.123456|${UUID}`;
    expect(listSupportTicketsSchema.safeParse({ cursor }).success).toBe(true);
    expect(listSupportTicketsSchema.safeParse({ cursor: "2|x|y" }).success).toBe(false);
    expect(listSupportTicketsSchema.safeParse({}).success).toBe(true);
  });
});

describe("answer schemas", () => {
  it("create answers ok with a number or a failure status", () => {
    expect(supportCreateAnswerSchema.safeParse({ status: "ok", number: 5 }).success).toBe(true);
    expect(supportCreateAnswerSchema.safeParse({ status: "ok" }).success).toBe(false);
    expect(supportCreateAnswerSchema.safeParse({ status: SupportRpcStatus.Limit }).success).toBe(
      true,
    );
  });

  it("list and get never expose notes, staff user or assignee", () => {
    const summary = {
      number: 1,
      category: "other",
      requestKind: null,
      orderNumber: null,
      subject: "Ajuda",
      status: "open",
      createdAt: "2027-01-01T00:00:00Z",
      updatedAt: "2027-01-01T00:00:00Z",
    };
    expect(
      supportListAnswerSchema.safeParse({ status: "ok", items: [summary], next: null }).success,
    ).toBe(true);
    const parsed = supportGetAnswerSchema.parse({
      status: "ok",
      ticket: {
        ...summary,
        closedAt: null,
        canReply: true,
        assignee: "x",
        notes: [{ body: "secret" }],
        messages: [
          {
            id: UUID,
            author: "staff",
            body: "olá",
            createdAt: "2027-01-01T00:00:00Z",
            authorUserId: "x",
            attachments: [{ id: UUID, mime: "image/png", sizeBytes: 10, name: null }],
          },
        ],
      },
    });
    const serialized = JSON.stringify(parsed);
    expect(serialized).not.toContain("secret");
    expect(serialized).not.toContain("assignee");
    expect(serialized).not.toContain("authorUserId");
  });
});

describe("isSupportReopenable", () => {
  it("allows a reply inside the window only", () => {
    const closed = new Date("2027-01-01T00:00:00Z");
    const day = 24 * 60 * 60 * 1000;
    expect(isSupportReopenable(closed, new Date(closed.getTime() + 29 * day))).toBe(true);
    expect(
      isSupportReopenable(closed, new Date(closed.getTime() + SUPPORT_REOPEN_WINDOW_DAYS * day)),
    ).toBe(false);
  });
});
