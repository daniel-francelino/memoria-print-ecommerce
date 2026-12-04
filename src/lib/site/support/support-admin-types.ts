import { z } from "zod";
import { pageField, pageSizeField } from "@/lib/shared/pagination";
import {
  normalizeSupportText,
  SUPPORT_NOTE_MAX,
  supportAttachmentsField,
  supportBodyField,
  SupportAuthor,
  SupportCategory,
  SupportEventKind,
  SupportMime,
  supportNumberField,
  SupportRequestKind,
  SupportStatus,
} from "./support-types";

export const SupportAdminAssigned = { Any: "any", Me: "me", Unassigned: "unassigned" } as const;
export type SupportAdminAssigned = (typeof SupportAdminAssigned)[keyof typeof SupportAdminAssigned];

export const SupportAdminOrder = {
  Priority: "priority",
  Newest: "newest",
  Oldest: "oldest",
} as const;
export type SupportAdminOrder = (typeof SupportAdminOrder)[keyof typeof SupportAdminOrder];

export const SUPPORT_ADMIN_PAGE_SIZE = 20;
export const SUPPORT_ADMIN_PAGE_SIZE_MAX = 100;
export const SUPPORT_ADMIN_QUERY_MAX = 100;

export const SupportAdminMessage = {
  NoteLength: "support_note_length",
  QueryLength: "support_query_length",
  VersionInvalid: "support_version_invalid",
} as const;

export const supportAdminAssignedLabels: Record<SupportAdminAssigned, string> = {
  [SupportAdminAssigned.Any]: "Todos",
  [SupportAdminAssigned.Me]: "Atribuídos a mim",
  [SupportAdminAssigned.Unassigned]: "Sem responsável",
};

export const supportAdminOrderLabels: Record<SupportAdminOrder, string> = {
  [SupportAdminOrder.Priority]: "Prioridade",
  [SupportAdminOrder.Newest]: "Mais recentes",
  [SupportAdminOrder.Oldest]: "Mais antigos",
};

export const supportEventLabels: Record<SupportEventKind, string> = {
  [SupportEventKind.Created]: "Chamado criado",
  [SupportEventKind.CustomerReply]: "Resposta do cliente",
  [SupportEventKind.Closed]: "Chamado fechado",
  [SupportEventKind.Reopened]: "Chamado reaberto",
  [SupportEventKind.StaffReply]: "Resposta da equipe",
  [SupportEventKind.StatusChanged]: "Status alterado",
  [SupportEventKind.Assigned]: "Responsável atribuído",
  [SupportEventKind.Unassigned]: "Responsável removido",
  [SupportEventKind.NoteAdded]: "Nota interna adicionada",
};

const statusField = z.nativeEnum(SupportStatus);
const versionField = z
  .number()
  .int(SupportAdminMessage.VersionInvalid)
  .min(1, SupportAdminMessage.VersionInvalid);

export const supportNoteField = z
  .string()
  .transform(normalizeSupportText)
  .pipe(
    z
      .string()
      .min(1, SupportAdminMessage.NoteLength)
      .max(SUPPORT_NOTE_MAX, SupportAdminMessage.NoteLength),
  );

export const supportAdminListSchema = z
  .object({
    status: statusField.optional(),
    category: z.nativeEnum(SupportCategory).optional(),
    assigned: z.nativeEnum(SupportAdminAssigned).default(SupportAdminAssigned.Any),
    query: z
      .string()
      .transform((value) => value.trim())
      .pipe(z.string().max(SUPPORT_ADMIN_QUERY_MAX, SupportAdminMessage.QueryLength))
      .optional(),
    order: z.nativeEnum(SupportAdminOrder).default(SupportAdminOrder.Priority),
    page: pageField.default(1),
    pageSize: pageSizeField(SUPPORT_ADMIN_PAGE_SIZE_MAX).default(SUPPORT_ADMIN_PAGE_SIZE),
  })
  .strict();
export type SupportAdminListInput = z.infer<typeof supportAdminListSchema>;

export const supportAdminGetSchema = z.object({ number: supportNumberField }).strict();

export const supportAdminAttachmentSchema = z.object({ attachmentId: z.string().uuid() }).strict();

export const supportAdminReplySchema = z
  .object({
    number: supportNumberField,
    body: supportBodyField,
    needsInfo: z.boolean().default(false),
    attachments: supportAttachmentsField.default([]),
    version: versionField,
  })
  .strict();
export type SupportAdminReplyInput = z.infer<typeof supportAdminReplySchema>;

export const supportAdminNoteSchema = z
  .object({ number: supportNumberField, body: supportNoteField })
  .strict();

export const supportAdminAssignSchema = z
  .object({ number: supportNumberField, assigneeId: z.string().uuid().nullable() })
  .strict();

export const supportAdminSetStatusSchema = z
  .object({ number: supportNumberField, status: statusField, version: versionField })
  .strict();

export const supportAdminVersionedSchema = z
  .object({ number: supportNumberField, version: versionField })
  .strict();

export const supportAdminRowOutputSchema = z.object({
  number: z.coerce.number(),
  category: z.nativeEnum(SupportCategory),
  request_kind: z.nativeEnum(SupportRequestKind).nullable(),
  order_number: z.string().nullable(),
  subject: z.string(),
  status: statusField,
  assigned_to_me: z.boolean(),
  assignee_name: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
  last_customer_at: z.string(),
  last_staff_at: z.string().nullable(),
  total: z.coerce.number(),
});
export const supportAdminRowsOutputSchema = z.array(supportAdminRowOutputSchema);

export const supportAdminCountsOutputSchema = z.array(
  z.object({
    status: statusField,
    total: z.coerce.number(),
    data_requests: z.coerce.number(),
    unassigned: z.coerce.number(),
  }),
);

export type SupportAdminRow = {
  number: number;
  category: SupportCategory;
  requestKind: SupportRequestKind | null;
  orderNumber: string | null;
  subject: string;
  status: SupportStatus;
  assignedToMe: boolean;
  assigneeName: string | null;
  createdAt: string;
  updatedAt: string;
  lastCustomerAt: string;
  lastStaffAt: string | null;
};

export type SupportAdminCounts = {
  byStatus: Record<SupportStatus, number>;
  openCount: number;
  dataRequests: number;
  unassigned: number;
  total: number;
};

const attachmentViewSchema = z.object({
  id: z.string().uuid(),
  mime: z.nativeEnum(SupportMime),
  sizeBytes: z.number().int().positive(),
  name: z.string().nullable(),
});

export const supportAdminGetOutputSchema = z.object({
  ticket: z.object({
    number: z.number().int().positive(),
    category: z.nativeEnum(SupportCategory),
    requestKind: z.nativeEnum(SupportRequestKind).nullable(),
    orderNumber: z.string().nullable(),
    subject: z.string(),
    status: statusField,
    locale: z.string(),
    version: z.number().int().positive(),
    customerEmail: z.string().nullable(),
    assignedToMe: z.boolean(),
    assigneeId: z.string().uuid().nullable(),
    assigneeName: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
    lastCustomerAt: z.string(),
    lastStaffAt: z.string().nullable(),
    closedAt: z.string().nullable(),
    redacted: z.boolean(),
  }),
  messages: z.array(
    z.object({
      id: z.string().uuid(),
      author: z.nativeEnum(SupportAuthor),
      authorName: z.string().nullable(),
      body: z.string(),
      createdAt: z.string(),
      redacted: z.boolean(),
      attachments: z.array(attachmentViewSchema),
    }),
  ),
  notes: z.array(
    z.object({
      id: z.string().uuid(),
      body: z.string(),
      authorName: z.string().nullable(),
      createdAt: z.string(),
      redacted: z.boolean(),
    }),
  ),
  events: z.array(
    z.object({
      id: z.string().uuid(),
      kind: z.nativeEnum(SupportEventKind),
      actorName: z.string().nullable(),
      createdAt: z.string(),
    }),
  ),
});
export type SupportAdminTicket = z.infer<typeof supportAdminGetOutputSchema>;

export const supportAdminAttachmentOutputSchema = z.object({
  path: z.string(),
  mime: z.nativeEnum(SupportMime),
  sizeBytes: z.number().int().positive(),
  name: z.string().nullable(),
  ticketNumber: z.number().int().positive(),
});

export const supportAdminReplyOutputSchema = z.object({
  status: statusField,
  version: z.number().int().positive(),
  messageId: z.string().uuid(),
});

export const supportAdminStatusOutputSchema = z.object({
  status: statusField,
  version: z.number().int().positive(),
});

export const supportAdminAssignOutputSchema = z.object({ version: z.number().int().positive() });

export const supportAdminAssigneesOutputSchema = z.array(
  z.object({ id: z.string().uuid(), name: z.string() }),
);
export type SupportAdminAssignee = { id: string; name: string };

export const supportAdminNoteOutputSchema = z.object({ noteId: z.string().uuid() });

export type SupportAdminAttachmentFile = {
  url: string;
  mime: SupportMime;
  sizeBytes: number;
  name: string | null;
};
