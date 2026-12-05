import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { Action } from "@/lib/shared/auth/actions";
import { requireActionServer, type Caller } from "@/lib/shared/auth/server-guards";
import {
  denied,
  fail,
  invalid,
  notFound,
  pageOf,
  parseOutput,
  rangeOf,
  type Page,
  type Result,
} from "@/lib/shared/server-utils";
import {
  supportAdminAssigneesOutputSchema,
  supportAdminAssignOutputSchema,
  supportAdminAssignSchema,
  supportAdminAttachmentOutputSchema,
  supportAdminAttachmentSchema,
  supportAdminCountsOutputSchema,
  supportAdminGetOutputSchema,
  supportAdminGetSchema,
  supportAdminListSchema,
  supportAdminNoteOutputSchema,
  supportAdminNoteSchema,
  supportAdminReplyOutputSchema,
  supportAdminReplySchema,
  supportAdminRowsOutputSchema,
  supportAdminSetStatusSchema,
  supportAdminStatusOutputSchema,
  supportAdminVersionedSchema,
  type SupportAdminAssignee,
  type SupportAdminAttachmentFile,
  type SupportAdminCounts,
  type SupportAdminRow,
  type SupportAdminTicket,
} from "./support-admin-types";
import { supportStorage } from "@/lib/site/shop/support/support-storage.server";
import {
  SUPPORT_ATTACHMENT_URL_SECONDS,
  SupportMessage,
  SupportStatus,
  type SupportAttachmentInput,
} from "./support-types";

const LIST_ERROR = "Não foi possível carregar os chamados de suporte.";
const COUNT_ERROR = "Não foi possível contar os chamados de suporte.";
const GET_ERROR = "Não foi possível carregar o chamado de suporte.";
const FILE_ERROR = "Não foi possível abrir a imagem.";
const REPLY_ERROR = "Não foi possível enviar a resposta.";
const NOTE_ERROR = "Não foi possível salvar a nota.";
const ASSIGNEES_ERROR = "Não foi possível carregar a equipe.";
const ASSIGN_ERROR = "Não foi possível atribuir o chamado.";
const STATUS_ERROR = "Não foi possível alterar o status do chamado.";

const NO_STORE = "private, no-store";

const markNoStore = () => setResponseHeader("Cache-Control", NO_STORE);

type AdminRpc = (
  name: string,
  args: Record<string, unknown>,
) => PromiseLike<{ data: unknown; error: { message: string } | null }>;

const callRpc = (caller: Caller, name: string, args: Record<string, unknown>) =>
  (caller.supabase as { rpc: AdminRpc }).rpc(name, args);

const attachmentsPresent = async (attachments: SupportAttachmentInput[]): Promise<boolean> => {
  if (attachments.length === 0) return true;
  const storage = supportStorage()?.storage;
  if (!storage) return false;
  const infos = await Promise.all(attachments.map((item) => storage.stat(item.path)));
  return infos.every(
    (info, index) =>
      info !== null &&
      info.size === attachments[index]?.size &&
      info.contentType === attachments[index]?.mime,
  );
};

export const listSupportTickets = createServerFn({ method: "GET" })
  .validator(supportAdminListSchema)
  .handler(async ({ data }): Promise<Result<Page<SupportAdminRow>>> => {
    markNoStore();
    const caller = await requireActionServer(Action.Support.View);
    if (!caller) return denied;
    const [offset] = rangeOf(data.page, data.pageSize);
    const { data: rows, error } = await callRpc(caller, "support_admin_list", {
      p_status: data.status ?? null,
      p_category: data.category ?? null,
      p_assigned: data.assigned,
      p_query: data.query || null,
      p_limit: data.pageSize,
      p_offset: offset,
      p_order: data.order,
    });
    if (error) return fail(error, LIST_ERROR);
    const parsed = parseOutput(supportAdminRowsOutputSchema, rows ?? [], LIST_ERROR);
    if (!parsed.ok) return parsed;
    const list: SupportAdminRow[] = parsed.value.map((row) => ({
      number: row.number,
      category: row.category,
      requestKind: row.request_kind,
      orderNumber: row.order_number,
      subject: row.subject,
      status: row.status,
      assignedToMe: row.assigned_to_me,
      assigneeName: row.assignee_name,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      lastCustomerAt: row.last_customer_at,
      lastStaffAt: row.last_staff_at,
    }));
    return { ok: true, ...pageOf(list, parsed.value[0]?.total ?? 0, data) };
  });

const loadCounts = async (caller: Caller): Promise<Result<{ counts: SupportAdminCounts }>> => {
  const { data, error } = await callRpc(caller, "support_admin_counts", {});
  if (error) return fail(error, COUNT_ERROR);
  const parsed = parseOutput(supportAdminCountsOutputSchema, data ?? [], COUNT_ERROR);
  if (!parsed.ok) return parsed;
  const byStatus: Record<SupportStatus, number> = {
    [SupportStatus.Open]: 0,
    [SupportStatus.Answered]: 0,
    [SupportStatus.WaitingCustomer]: 0,
    [SupportStatus.Closed]: 0,
  };
  let dataRequests = 0;
  let unassigned = 0;
  for (const row of parsed.value) {
    byStatus[row.status] = row.total;
    if (row.status !== SupportStatus.Closed) {
      dataRequests += row.data_requests;
      unassigned += row.unassigned;
    }
  }
  return {
    ok: true,
    counts: {
      byStatus,
      openCount: byStatus[SupportStatus.Open],
      dataRequests,
      unassigned,
      total: Object.values(byStatus).reduce((sum, value) => sum + value, 0),
    },
  };
};

export const countSupportTickets = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ counts: SupportAdminCounts }>> => {
    const caller = await requireActionServer(Action.Support.View);
    if (!caller) return denied;
    return loadCounts(caller);
  },
);

export const getSupportOpenCount = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ openCount: number }>> => {
    const caller = await requireActionServer(Action.Support.View);
    if (!caller) return denied;
    const result = await loadCounts(caller);
    return result.ok ? { ok: true, openCount: result.counts.openCount } : result;
  },
);

export const getSupportTicket = createServerFn({ method: "GET" })
  .validator(supportAdminGetSchema)
  .handler(async ({ data }): Promise<Result<{ detail: SupportAdminTicket }>> => {
    markNoStore();
    const caller = await requireActionServer(Action.Support.View);
    if (!caller) return denied;
    const { data: raw, error } = await callRpc(caller, "support_admin_get", {
      p_number: data.number,
    });
    if (error) return fail(error, GET_ERROR);
    const parsed = parseOutput(supportAdminGetOutputSchema, raw, GET_ERROR);
    if (!parsed.ok) return parsed;
    return { ok: true, detail: parsed.value };
  });

export const getSupportAttachmentFile = createServerFn({ method: "GET" })
  .validator(supportAdminAttachmentSchema)
  .handler(async ({ data }): Promise<Result<{ file: SupportAdminAttachmentFile }>> => {
    markNoStore();
    const caller = await requireActionServer(Action.Support.View);
    if (!caller) return denied;
    const { data: raw, error } = await callRpc(caller, "support_admin_attachment_get", {
      p_attachment: data.attachmentId,
    });
    if (error) return fail(error, FILE_ERROR);
    const parsed = parseOutput(supportAdminAttachmentOutputSchema, raw, FILE_ERROR);
    if (!parsed.ok) return parsed;
    const storage = supportStorage()?.storage;
    if (!storage) return notFound(FILE_ERROR);
    const urls = await storage.signUrls(
      [parsed.value.path],
      SUPPORT_ATTACHMENT_URL_SECONDS,
      undefined,
      false,
    );
    const url = urls.get(parsed.value.path);
    if (!url) return notFound(FILE_ERROR);
    return {
      ok: true,
      file: {
        url,
        mime: parsed.value.mime,
        sizeBytes: parsed.value.sizeBytes,
        name: parsed.value.name,
      },
    };
  });

export const replySupportTicket = createServerFn({ method: "POST" })
  .validator(supportAdminReplySchema)
  .handler(
    async ({
      data,
    }): Promise<Result<{ status: SupportStatus; version: number; messageId: string }>> => {
      const caller = await requireActionServer(Action.Support.Reply);
      if (!caller) return denied;
      if (!(await attachmentsPresent(data.attachments)))
        return invalid(REPLY_ERROR, { attachments: SupportMessage.AttachmentPath });
      const { data: raw, error } = await callRpc(caller, "support_admin_reply", {
        p_number: data.number,
        p_body: data.body,
        p_needs_info: data.needsInfo,
        p_attachments: data.attachments,
        p_version: data.version,
      });
      if (error) return fail(error, REPLY_ERROR);
      const parsed = parseOutput(supportAdminReplyOutputSchema, raw, REPLY_ERROR);
      return parsed.ok ? { ok: true, ...parsed.value } : parsed;
    },
  );

export const addSupportNote = createServerFn({ method: "POST" })
  .validator(supportAdminNoteSchema)
  .handler(async ({ data }): Promise<Result<{ noteId: string }>> => {
    const caller = await requireActionServer(Action.Support.Reply);
    if (!caller) return denied;
    const { data: raw, error } = await callRpc(caller, "support_admin_note_add", {
      p_number: data.number,
      p_body: data.body,
    });
    if (error) return fail(error, NOTE_ERROR);
    const parsed = parseOutput(supportAdminNoteOutputSchema, raw, NOTE_ERROR);
    return parsed.ok ? { ok: true, ...parsed.value } : parsed;
  });

export const listSupportAssignees = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ assignees: SupportAdminAssignee[] }>> => {
    markNoStore();
    const caller = await requireActionServer(Action.Support.Reply);
    if (!caller) return denied;
    const { data, error } = await callRpc(caller, "support_admin_assignees", {});
    if (error) return fail(error, ASSIGNEES_ERROR);
    const parsed = parseOutput(supportAdminAssigneesOutputSchema, data ?? [], ASSIGNEES_ERROR);
    return parsed.ok ? { ok: true, assignees: parsed.value } : parsed;
  },
);

export const assignSupportTicket = createServerFn({ method: "POST" })
  .validator(supportAdminAssignSchema)
  .handler(async ({ data }): Promise<Result<{ version: number }>> => {
    const caller = await requireActionServer(Action.Support.Reply);
    if (!caller) return denied;
    const { data: raw, error } = await callRpc(caller, "support_admin_assign", {
      p_number: data.number,
      p_assignee: data.assigneeId,
    });
    if (error) return fail(error, ASSIGN_ERROR);
    const parsed = parseOutput(supportAdminAssignOutputSchema, raw, ASSIGN_ERROR);
    return parsed.ok ? { ok: true, ...parsed.value } : parsed;
  });

type StatusResult = Result<{ status: SupportStatus; version: number }>;

const statusCall = async (name: string, args: Record<string, unknown>): Promise<StatusResult> => {
  const caller = await requireActionServer(Action.Support.Close);
  if (!caller) return denied;
  const { data: raw, error } = await callRpc(caller, name, args);
  if (error) return fail(error, STATUS_ERROR);
  const parsed = parseOutput(supportAdminStatusOutputSchema, raw, STATUS_ERROR);
  return parsed.ok ? { ok: true, ...parsed.value } : parsed;
};

export const setSupportTicketStatus = createServerFn({ method: "POST" })
  .validator(supportAdminSetStatusSchema)
  .handler(async ({ data }): Promise<StatusResult> =>
    statusCall("support_admin_set_status", {
      p_number: data.number,
      p_status: data.status,
      p_version: data.version,
    }),
  );

export const closeSupportTicket = createServerFn({ method: "POST" })
  .validator(supportAdminVersionedSchema)
  .handler(async ({ data }): Promise<StatusResult> =>
    statusCall("support_admin_close", { p_number: data.number, p_version: data.version }),
  );

export const reopenSupportTicket = createServerFn({ method: "POST" })
  .validator(supportAdminVersionedSchema)
  .handler(async ({ data }): Promise<StatusResult> =>
    statusCall("support_admin_reopen", { p_number: data.number, p_version: data.version }),
  );
