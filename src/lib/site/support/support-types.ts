import { z } from "zod";
import type { ValueOf } from "@/lib/shared/enums";

export const SupportCategory = {
  Order: "order",
  DataRequest: "data_request",
  Other: "other",
} as const;
export type SupportCategory = ValueOf<typeof SupportCategory>;

export const SupportRequestKind = {
  Access: "access",
  Erasure: "erasure",
  Rectification: "rectification",
  Other: "other",
} as const;
export type SupportRequestKind = ValueOf<typeof SupportRequestKind>;

export const SupportStatus = {
  Open: "open",
  Answered: "answered",
  WaitingCustomer: "waiting_customer",
  Closed: "closed",
} as const;
export type SupportStatus = ValueOf<typeof SupportStatus>;

export const SupportAuthor = { Customer: "customer", Staff: "staff" } as const;
export type SupportAuthor = ValueOf<typeof SupportAuthor>;

export const SupportEventKind = {
  Created: "created",
  CustomerReply: "customer_reply",
  Closed: "closed",
  Reopened: "reopened",
  StaffReply: "staff_reply",
  StatusChanged: "status_changed",
  Assigned: "assigned",
  Unassigned: "unassigned",
  NoteAdded: "note_added",
} as const;
export type SupportEventKind = ValueOf<typeof SupportEventKind>;

export const SupportRpcStatus = {
  Ok: "ok",
  None: "none",
  Invalid: "invalid",
  NotFound: "not_found",
  Limit: "limit",
  MessageLimit: "message_limit",
  AttachmentLimit: "attachment_limit",
  Expired: "expired",
} as const;
export type SupportRpcStatus = ValueOf<typeof SupportRpcStatus>;

export const SupportMime = {
  Jpeg: "image/jpeg",
  Png: "image/png",
  Webp: "image/webp",
} as const;
export type SupportMime = ValueOf<typeof SupportMime>;

export const SUPPORT_EXTENSION_BY_MIME: Record<SupportMime, string> = {
  [SupportMime.Jpeg]: "jpg",
  [SupportMime.Png]: "png",
  [SupportMime.Webp]: "webp",
};

export const SUPPORT_SUBJECT_MIN = 3;
export const SUPPORT_SUBJECT_MAX = 120;
export const SUPPORT_BODY_MIN = 1;
export const SUPPORT_BODY_MAX = 4000;
export const SUPPORT_NOTE_MAX = 2000;
export const SUPPORT_ORDER_NUMBER_MAX = 40;
export const SUPPORT_HONEYPOT_MAX = 200;
export const SUPPORT_MAX_OPEN_TICKETS = 5;
export const SUPPORT_MAX_CUSTOMER_MESSAGES = 50;
export const SUPPORT_REOPEN_WINDOW_DAYS = 30;
export const SUPPORT_LIST_PAGE_SIZE = 20;

export const SUPPORT_ATTACHMENT_MAX_COUNT = 3;
export const SUPPORT_ATTACHMENT_MAX_PER_TICKET = 30;
export const SUPPORT_ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024;
export const SUPPORT_ATTACHMENT_NAME_MAX = 200;
export const SUPPORT_ATTACHMENT_MAX_PER_ACCOUNT = 100;
export const SUPPORT_ATTACHMENT_MIMES: readonly SupportMime[] = Object.values(SupportMime);
export const SUPPORT_STORAGE_PREFIX = "support";
export const SUPPORT_ATTACHMENT_URL_SECONDS = 300;

export const SupportMessage = {
  CategoryInvalid: "support_category_invalid",
  KindRequired: "support_request_kind_required",
  KindNotAllowed: "support_request_kind_not_allowed",
  SubjectLength: "support_subject_length",
  BodyLength: "support_body_length",
  OrderNumberInvalid: "support_order_number_invalid",
  NumberInvalid: "support_number_invalid",
  CursorInvalid: "support_cursor_invalid",
  AttachmentMime: "support_attachment_mime",
  AttachmentSize: "support_attachment_size",
  AttachmentCount: "support_attachment_count",
  AttachmentPath: "support_attachment_path",
  AttachmentName: "support_attachment_name",
  HiddenCharacters: "support_hidden_characters",
  AttachmentDuplicate: "support_attachment_duplicate",
} as const;
export type SupportMessage = ValueOf<typeof SupportMessage>;

const UUID_PATTERN = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const ATTACHMENT_PATH_PATTERN = new RegExp(
  `^${SUPPORT_STORAGE_PREFIX}/${UUID_PATTERN}\\.(${Object.values(SUPPORT_EXTENSION_BY_MIME).join("|")})$`,
);
const CURSOR_PATTERN = new RegExp(
  `^[01]\\|\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{6}\\|${UUID_PATTERN}$`,
);
const ORDER_NUMBER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;
export const SUPPORT_HIDDEN_CHARACTER_CLASS =
  "\\u200B-\\u200F\\u202A-\\u202E\\u2060\\u2066-\\u2069\\uFEFF";
const HIDDEN_CHARACTERS = new RegExp(`[${SUPPORT_HIDDEN_CHARACTER_CLASS}]`);
export const hasNoSupportHiddenCharacters = (value: string): boolean =>
  !HIDDEN_CHARACTERS.test(value);
const KEPT_CONTROLS = new Set([9, 10]);
const C0_END = 32;
const C1_START = 127;
const C1_END = 159;

const isDroppedControl = (code: number): boolean =>
  (code < C0_END && !KEPT_CONTROLS.has(code)) || (code >= C1_START && code <= C1_END);

export const normalizeSupportText = (value: string): string =>
  [...value.replace(/\r\n?/g, "\n")]
    .filter((char) => !isDroppedControl(char.charCodeAt(0)))
    .join("")
    .trim();

const normalizedLine = (value: string): string =>
  normalizeSupportText(value).replace(/\s*\n\s*/g, " ");

export const supportAttachmentPath = (id: string, mime: SupportMime): string =>
  `${SUPPORT_STORAGE_PREFIX}/${id}.${SUPPORT_EXTENSION_BY_MIME[mime]}`;

export const supportAttachmentPathMatchesMime = (path: string, mime: SupportMime): boolean =>
  ATTACHMENT_PATH_PATTERN.test(path) && path.endsWith(`.${SUPPORT_EXTENSION_BY_MIME[mime]}`);

export const supportCategoryLabels: Record<SupportCategory, string> = {
  [SupportCategory.Order]: "Pedido",
  [SupportCategory.DataRequest]: "Solicitação de dados",
  [SupportCategory.Other]: "Outro assunto",
};

export const supportRequestKindLabels: Record<SupportRequestKind, string> = {
  [SupportRequestKind.Access]: "Acesso",
  [SupportRequestKind.Erasure]: "Apagamento",
  [SupportRequestKind.Rectification]: "Retificação",
  [SupportRequestKind.Other]: "Outro",
};

export const supportStatusLabels: Record<SupportStatus, string> = {
  [SupportStatus.Open]: "Aberto",
  [SupportStatus.Answered]: "Respondido",
  [SupportStatus.WaitingCustomer]: "À espera do cliente",
  [SupportStatus.Closed]: "Fechado",
};

export const supportSubjectField = z
  .string()
  .transform(normalizedLine)
  .pipe(
    z
      .string()
      .min(SUPPORT_SUBJECT_MIN, SupportMessage.SubjectLength)
      .max(SUPPORT_SUBJECT_MAX, SupportMessage.SubjectLength)
      .refine(hasNoSupportHiddenCharacters, SupportMessage.HiddenCharacters),
  );

export const supportBodyField = z
  .string()
  .transform(normalizeSupportText)
  .pipe(
    z
      .string()
      .min(SUPPORT_BODY_MIN, SupportMessage.BodyLength)
      .max(SUPPORT_BODY_MAX, SupportMessage.BodyLength),
  );

export const supportNumberField = z
  .number()
  .int(SupportMessage.NumberInvalid)
  .positive(SupportMessage.NumberInvalid);

export const supportAttachmentSchema = z
  .object({
    path: z.string().regex(ATTACHMENT_PATH_PATTERN, SupportMessage.AttachmentPath),
    mime: z.enum([SupportMime.Jpeg, SupportMime.Png, SupportMime.Webp], {
      message: SupportMessage.AttachmentMime,
    }),
    size: z
      .number()
      .int(SupportMessage.AttachmentSize)
      .min(1, SupportMessage.AttachmentSize)
      .max(SUPPORT_ATTACHMENT_MAX_BYTES, SupportMessage.AttachmentSize),
    name: z
      .string()
      .transform(normalizedLine)
      .pipe(
        z
          .string()
          .min(1, SupportMessage.AttachmentName)
          .max(SUPPORT_ATTACHMENT_NAME_MAX, SupportMessage.AttachmentName)
          .refine(hasNoSupportHiddenCharacters, SupportMessage.HiddenCharacters),
      )
      .nullable()
      .optional(),
  })
  .strict()
  .refine((item) => supportAttachmentPathMatchesMime(item.path, item.mime), {
    message: SupportMessage.AttachmentPath,
    path: ["path"],
  });
export type SupportAttachmentInput = z.infer<typeof supportAttachmentSchema>;

export const supportAttachmentsField = z
  .array(supportAttachmentSchema)
  .max(SUPPORT_ATTACHMENT_MAX_COUNT, SupportMessage.AttachmentCount)
  .refine((items) => new Set(items.map((item) => item.path)).size === items.length, {
    message: SupportMessage.AttachmentDuplicate,
  });

export const supportOrderNumberField = z
  .string()
  .transform(normalizedLine)
  .pipe(
    z
      .string()
      .max(SUPPORT_ORDER_NUMBER_MAX, SupportMessage.OrderNumberInvalid)
      .refine(
        (value) => value === "" || ORDER_NUMBER_PATTERN.test(value),
        SupportMessage.OrderNumberInvalid,
      ),
  );

export const createSupportTicketSchema = z
  .object({
    category: z.enum([SupportCategory.Order, SupportCategory.DataRequest, SupportCategory.Other], {
      message: SupportMessage.CategoryInvalid,
    }),
    requestKind: z
      .enum([
        SupportRequestKind.Access,
        SupportRequestKind.Erasure,
        SupportRequestKind.Rectification,
        SupportRequestKind.Other,
      ])
      .nullable()
      .optional(),
    orderNumber: supportOrderNumberField.optional(),
    subject: supportSubjectField,
    body: supportBodyField,
    attachments: supportAttachmentsField.default([]),
    website: z.string().max(SUPPORT_HONEYPOT_MAX).default(""),
  })
  .strict()
  .superRefine((value, context) => {
    const isData = value.category === SupportCategory.DataRequest;
    if (isData && !value.requestKind)
      context.addIssue({
        code: "custom",
        path: ["requestKind"],
        message: SupportMessage.KindRequired,
      });
    if (!isData && value.requestKind)
      context.addIssue({
        code: "custom",
        path: ["requestKind"],
        message: SupportMessage.KindNotAllowed,
      });
  });
export type CreateSupportTicketInput = z.infer<typeof createSupportTicketSchema>;

export const replySupportTicketSchema = z
  .object({
    number: supportNumberField,
    body: supportBodyField,
    attachments: supportAttachmentsField.default([]),
    website: z.string().max(SUPPORT_HONEYPOT_MAX).default(""),
  })
  .strict();
export type ReplySupportTicketInput = z.infer<typeof replySupportTicketSchema>;

export const closeSupportTicketSchema = z.object({ number: supportNumberField }).strict();
export type CloseSupportTicketInput = z.infer<typeof closeSupportTicketSchema>;

export const getSupportTicketSchema = z.object({ number: supportNumberField }).strict();
export type GetSupportTicketInput = z.infer<typeof getSupportTicketSchema>;

export const listSupportTicketsSchema = z
  .object({
    cursor: z.string().regex(CURSOR_PATTERN, SupportMessage.CursorInvalid).nullable().optional(),
  })
  .strict();
export type ListSupportTicketsInput = z.infer<typeof listSupportTicketsSchema>;

export const supportAttachmentGetSchema = z
  .object({ number: supportNumberField, attachmentId: z.string().uuid() })
  .strict();

const rpcStatusSchema = z.nativeEnum(SupportRpcStatus);
const failureStatusSchema = z.enum([
  SupportRpcStatus.None,
  SupportRpcStatus.Invalid,
  SupportRpcStatus.NotFound,
  SupportRpcStatus.Limit,
  SupportRpcStatus.MessageLimit,
  SupportRpcStatus.AttachmentLimit,
  SupportRpcStatus.Expired,
]);

export const supportCreateAnswerSchema = z.union([
  z.object({ status: z.literal(SupportRpcStatus.Ok), number: z.number().int().positive() }),
  z.object({ status: failureStatusSchema }),
]);

export const supportPlainAnswerSchema = z.object({ status: rpcStatusSchema });

const supportAttachmentViewSchema = z.object({
  id: z.string().uuid(),
  mime: z.nativeEnum(SupportMime),
  sizeBytes: z.number().int().positive(),
  name: z.string().nullable(),
});
export type SupportAttachmentView = z.infer<typeof supportAttachmentViewSchema>;

const supportMessageViewSchema = z.object({
  id: z.string().uuid(),
  author: z.nativeEnum(SupportAuthor),
  body: z.string(),
  createdAt: z.string(),
  attachments: z.array(supportAttachmentViewSchema),
});
export type SupportMessageView = z.infer<typeof supportMessageViewSchema>;

const supportTicketSummarySchema = z.object({
  number: z.number().int().positive(),
  category: z.nativeEnum(SupportCategory),
  requestKind: z.nativeEnum(SupportRequestKind).nullable(),
  orderNumber: z.string().nullable(),
  subject: z.string(),
  status: z.nativeEnum(SupportStatus),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type SupportTicketSummary = z.infer<typeof supportTicketSummarySchema>;

export const supportListAnswerSchema = z.union([
  z.object({
    status: z.literal(SupportRpcStatus.Ok),
    items: z.array(supportTicketSummarySchema),
    next: z.string().nullable(),
  }),
  z.object({ status: failureStatusSchema }),
]);

export const supportGetAnswerSchema = z.union([
  z.object({
    status: z.literal(SupportRpcStatus.Ok),
    ticket: supportTicketSummarySchema.extend({
      closedAt: z.string().nullable(),
      canReply: z.boolean(),
      messages: z.array(supportMessageViewSchema),
    }),
  }),
  z.object({ status: failureStatusSchema }),
]);

export const supportAttachmentGetAnswerSchema = z.union([
  z.object({
    status: z.literal(SupportRpcStatus.Ok),
    path: z.string().regex(ATTACHMENT_PATH_PATTERN),
    mime: z.nativeEnum(SupportMime),
    sizeBytes: z.number().int().positive(),
    name: z.string().nullable(),
  }),
  z.object({ status: failureStatusSchema }),
]);

export const isSupportReopenable = (closedAt: Date, now: Date): boolean =>
  now.getTime() - closedAt.getTime() < SUPPORT_REOPEN_WINDOW_DAYS * 24 * 60 * 60 * 1000;
