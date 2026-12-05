import {
  ServiceRpc,
  type ServiceRpcArgs,
  type ServiceRpcName,
} from "@/lib/shared/supabase/service.server";
import {
  SupportFailure,
  SupportFormField,
  supportFailureOfStatus,
  type SupportAttachmentUrlOutcome,
  type SupportCreateOutcome,
  type SupportDoneOutcome,
  type SupportFailed,
  type SupportGetOutcome,
  type SupportListOutcome,
} from "@/lib/site/shop/support/support-outcome";
import {
  prepareSupportAttachments,
  type SupportUploadDeps,
  type SupportUploadFile,
} from "@/lib/site/shop/support/support-attachments";
import {
  SUPPORT_ATTACHMENT_URL_SECONDS,
  SUPPORT_LIST_PAGE_SIZE,
  SupportRpcStatus,
  createSupportTicketSchema,
  replySupportTicketSchema,
  supportAttachmentGetAnswerSchema,
  supportCreateAnswerSchema,
  supportGetAnswerSchema,
  supportListAnswerSchema,
  supportPlainAnswerSchema,
  type CloseSupportTicketInput,
  type GetSupportTicketInput,
  type ListSupportTicketsInput,
} from "@/lib/site/support/support-types";

const UNKNOWN_OUTCOME_REASON = "support_outcome_unknown";
const HOUR = "1 hour";
const DAY = "1 day";

export const SupportScope = {
  Create: "sup-create",
  Reply: "sup-reply",
  Close: "sup-close",
  Read: "sup-read",
} as const;

export const SUPPORT_LIMITS = {
  [SupportScope.Create]: { perIp: 10, perAccountHour: 3, perAccountDay: 10 },
  [SupportScope.Reply]: { perIp: 40, perAccountHour: 20, perAccountDay: null },
  [SupportScope.Close]: { perIp: 30, perAccountHour: 20, perAccountDay: null },
  [SupportScope.Read]: { perIp: 240, perAccountHour: 240, perAccountDay: null },
} as const;

export type SupportDeps = {
  rpc: (name: ServiceRpcName, args: ServiceRpcArgs) => Promise<unknown>;
  allowed: (key: string, limit: number, window: string) => Promise<boolean>;
  hmac: (value: string) => Promise<string>;
  tokenHash: (token: string) => Promise<string>;
  fail: (reason: string) => void;
  upload: SupportUploadDeps;
  signUrl: (path: string, seconds: number) => Promise<string | null>;
};

export type SupportRawFields = Readonly<Record<string, unknown>>;

const failed = (reason: SupportFailure): SupportFailed => ({ ok: false, reason });

const textOf = (value: unknown): string => (typeof value === "string" ? value : "");

export const isSupportHoneypotFilled = (fields: SupportRawFields): boolean =>
  textOf(fields[SupportFormField.Website]).trim() !== "";

type Gate = { ok: true; tokenHash: string } | SupportFailed;

const gate = async (
  deps: SupportDeps,
  scope: keyof typeof SUPPORT_LIMITS,
  ipHash: string,
  token: string | null,
): Promise<Gate> => {
  if (!token) return failed(SupportFailure.SignedOut);
  const limits = SUPPORT_LIMITS[scope];
  if (!(await deps.allowed(`${scope}:ip:${ipHash}`, limits.perIp, HOUR))) {
    deps.fail(SupportFailure.RateLimited);
    return failed(SupportFailure.RateLimited);
  }
  const tokenHash = await deps.tokenHash(token);
  const accountKey = await deps.hmac(tokenHash);
  if (accountKey === "") return failed(SupportFailure.Unavailable);
  if (!(await deps.allowed(`${scope}:acct:${accountKey}`, limits.perAccountHour, HOUR))) {
    deps.fail(SupportFailure.RateLimited);
    return failed(SupportFailure.RateLimited);
  }
  if (
    limits.perAccountDay !== null &&
    !(await deps.allowed(`${scope}:day:${accountKey}`, limits.perAccountDay, DAY))
  ) {
    deps.fail(SupportFailure.RateLimited);
    return failed(SupportFailure.RateLimited);
  }
  return { ok: true, tokenHash };
};

const callRpc = async (
  deps: SupportDeps,
  name: ServiceRpcName,
  args: ServiceRpcArgs,
): Promise<unknown | null> => {
  try {
    return await deps.rpc(name, args);
  } catch {
    deps.fail(SupportFailure.Unavailable);
    return null;
  }
};

const settleUpload = async (
  deps: SupportDeps,
  paths: string[],
  refused: boolean,
): Promise<void> => {
  if (refused) await cleanup(deps, paths);
  else deps.fail(UNKNOWN_OUTCOME_REASON);
};

const cleanup = async (deps: SupportDeps, paths: string[]) => {
  if (paths.length === 0) return;
  try {
    await deps.upload.remove(paths);
  } catch {
    deps.fail(SupportFailure.AttachmentUnavailable);
  }
};

export const runCreateSupportTicket = async (
  deps: SupportDeps,
  ipHash: string,
  token: string | null,
  fields: SupportRawFields,
  files: readonly SupportUploadFile[],
): Promise<SupportCreateOutcome> => {
  if (!token) return failed(SupportFailure.SignedOut);
  if (isSupportHoneypotFilled(fields)) return { ok: true, number: null };
  const opened = await gate(deps, SupportScope.Create, ipHash, token);
  if (!opened.ok) return opened;
  const parsed = createSupportTicketSchema.safeParse({
    category: fields[SupportFormField.Category],
    requestKind: textOf(fields[SupportFormField.RequestKind]) || null,
    orderNumber: textOf(fields[SupportFormField.OrderNumber]),
    subject: fields[SupportFormField.Subject],
    body: fields[SupportFormField.Body],
    attachments: [],
    website: "",
  });
  if (!parsed.success) return failed(SupportFailure.Invalid);
  const prepared = await prepareSupportAttachments(deps.upload, files);
  if (!prepared.ok) return prepared;
  const raw = await callRpc(deps, ServiceRpc.CustomerSupportCreate, {
    p_token_hash: opened.tokenHash,
    p_category: parsed.data.category,
    p_request_kind: parsed.data.requestKind ?? null,
    p_order_number: parsed.data.orderNumber ?? "",
    p_subject: parsed.data.subject,
    p_body: parsed.data.body,
    p_attachments: prepared.attachments,
  });
  const answer = supportCreateAnswerSchema.safeParse(raw);
  if (!answer.success || answer.data.status !== SupportRpcStatus.Ok || !("number" in answer.data)) {
    await settleUpload(deps, prepared.paths, answer.success);
    return failed(
      answer.success ? supportFailureOfStatus(answer.data.status) : SupportFailure.Unavailable,
    );
  }
  return { ok: true, number: answer.data.number };
};

export const runReplySupportTicket = async (
  deps: SupportDeps,
  ipHash: string,
  token: string | null,
  fields: SupportRawFields,
  files: readonly SupportUploadFile[],
): Promise<SupportDoneOutcome> => {
  if (!token) return failed(SupportFailure.SignedOut);
  if (isSupportHoneypotFilled(fields)) return { ok: true };
  const opened = await gate(deps, SupportScope.Reply, ipHash, token);
  if (!opened.ok) return opened;
  const parsed = replySupportTicketSchema.safeParse({
    number: Number(textOf(fields[SupportFormField.Number])),
    body: fields[SupportFormField.Body],
    attachments: [],
    website: "",
  });
  if (!parsed.success) return failed(SupportFailure.Invalid);
  const prepared = await prepareSupportAttachments(deps.upload, files);
  if (!prepared.ok) return prepared;
  const raw = await callRpc(deps, ServiceRpc.CustomerSupportReply, {
    p_token_hash: opened.tokenHash,
    p_number: parsed.data.number,
    p_body: parsed.data.body,
    p_attachments: prepared.attachments,
  });
  const answer = supportPlainAnswerSchema.safeParse(raw);
  if (!answer.success || answer.data.status !== SupportRpcStatus.Ok) {
    await settleUpload(deps, prepared.paths, answer.success);
    return failed(
      answer.success ? supportFailureOfStatus(answer.data.status) : SupportFailure.Unavailable,
    );
  }
  return { ok: true };
};

export const runCloseSupportTicket = async (
  deps: SupportDeps,
  ipHash: string,
  token: string | null,
  input: CloseSupportTicketInput,
): Promise<SupportDoneOutcome> => {
  const opened = await gate(deps, SupportScope.Close, ipHash, token);
  if (!opened.ok) return opened;
  const raw = await callRpc(deps, ServiceRpc.CustomerSupportClose, {
    p_token_hash: opened.tokenHash,
    p_number: input.number,
  });
  const answer = supportPlainAnswerSchema.safeParse(raw);
  if (!answer.success) return failed(SupportFailure.Unavailable);
  return answer.data.status === SupportRpcStatus.Ok
    ? { ok: true }
    : failed(supportFailureOfStatus(answer.data.status));
};

export const runListSupportTickets = async (
  deps: SupportDeps,
  ipHash: string,
  token: string | null,
  input: ListSupportTicketsInput,
): Promise<SupportListOutcome> => {
  const opened = await gate(deps, SupportScope.Read, ipHash, token);
  if (!opened.ok) return opened;
  const raw = await callRpc(deps, ServiceRpc.CustomerSupportList, {
    p_token_hash: opened.tokenHash,
    p_cursor: input.cursor ?? null,
    p_limit: SUPPORT_LIST_PAGE_SIZE,
  });
  const answer = supportListAnswerSchema.safeParse(raw);
  if (!answer.success) return failed(SupportFailure.Unavailable);
  if (answer.data.status !== SupportRpcStatus.Ok || !("items" in answer.data))
    return failed(supportFailureOfStatus(answer.data.status));
  return { ok: true, items: answer.data.items, next: answer.data.next };
};

export const runGetSupportTicket = async (
  deps: SupportDeps,
  ipHash: string,
  token: string | null,
  input: GetSupportTicketInput,
): Promise<SupportGetOutcome> => {
  const opened = await gate(deps, SupportScope.Read, ipHash, token);
  if (!opened.ok) return opened;
  const raw = await callRpc(deps, ServiceRpc.CustomerSupportGet, {
    p_token_hash: opened.tokenHash,
    p_number: input.number,
  });
  const answer = supportGetAnswerSchema.safeParse(raw);
  if (!answer.success) return failed(SupportFailure.Unavailable);
  if (answer.data.status !== SupportRpcStatus.Ok || !("ticket" in answer.data))
    return failed(supportFailureOfStatus(answer.data.status));
  return { ok: true, ticket: answer.data.ticket };
};

export const runGetSupportAttachmentUrl = async (
  deps: SupportDeps,
  ipHash: string,
  token: string | null,
  input: { number: number; attachmentId: string },
): Promise<SupportAttachmentUrlOutcome> => {
  const opened = await gate(deps, SupportScope.Read, ipHash, token);
  if (!opened.ok) return opened;
  const raw = await callRpc(deps, ServiceRpc.CustomerSupportAttachmentGet, {
    p_token_hash: opened.tokenHash,
    p_number: input.number,
    p_attachment: input.attachmentId,
  });
  const answer = supportAttachmentGetAnswerSchema.safeParse(raw);
  if (!answer.success) return failed(SupportFailure.Unavailable);
  if (answer.data.status !== SupportRpcStatus.Ok || !("path" in answer.data))
    return failed(supportFailureOfStatus(answer.data.status));
  let url: string | null = null;
  try {
    url = await deps.signUrl(answer.data.path, SUPPORT_ATTACHMENT_URL_SECONDS);
  } catch {
    url = null;
  }
  if (!url) {
    deps.fail(SupportFailure.AttachmentUnavailable);
    return failed(SupportFailure.AttachmentUnavailable);
  }
  return { ok: true, url, mime: answer.data.mime, name: answer.data.name };
};
