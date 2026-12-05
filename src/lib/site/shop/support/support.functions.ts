import { createServerFn } from "@tanstack/react-start";
import { logError } from "@/lib/shared/logger";
import { serviceRpc } from "@/lib/shared/supabase/service.server";
import { markNoStore, readAccountToken } from "@/lib/site/shop/account/account-cookie";
import { byteaOf, clientIp, isSameOrigin, sha256Hex } from "@/lib/site/shop/cart-cookie";
import { hashIp } from "@/lib/site/shop/ip-hash";
import { allowed } from "@/lib/site/shop/rate-limit";
import type { SupportUploadFile } from "@/lib/site/shop/support/support-attachments";
import {
  SupportFailure,
  SupportFormField,
  type SupportAttachmentUrlOutcome,
  type SupportCreateOutcome,
  type SupportDoneOutcome,
  type SupportGetOutcome,
  type SupportListOutcome,
} from "@/lib/site/shop/support/support-outcome";
import { signSupportUrl, supportUploadDeps } from "@/lib/site/shop/support/support-storage";
import {
  runCloseSupportTicket,
  runCreateSupportTicket,
  runGetSupportAttachmentUrl,
  runGetSupportTicket,
  runListSupportTickets,
  runReplySupportTicket,
  type SupportDeps,
} from "@/lib/site/shop/support/support";
import {
  closeSupportTicketSchema,
  getSupportTicketSchema,
  listSupportTicketsSchema,
  supportAttachmentGetSchema,
} from "@/lib/site/support/support-types";

const LOG_TAG = "support";

const buildDeps = (): SupportDeps => ({
  rpc: (name, args) => serviceRpc(name, args),
  allowed,
  hmac: async (value) => (await hashIp(value)) ?? "",
  tokenHash: async (token) => byteaOf(await sha256Hex(token)),
  fail: (reason) => logError(LOG_TAG, reason),
  upload: supportUploadDeps(),
  signUrl: signSupportUrl,
});

const ipHashOf = async (): Promise<string | null> => {
  if (!isSameOrigin()) return null;
  const ip = clientIp();
  return ip ? hashIp(ip) : null;
};

const unavailable = { ok: false, reason: SupportFailure.Unavailable } as const;

const formOf = (data: unknown): FormData => {
  if (!(data instanceof FormData)) throw new Error(SupportFailure.Invalid);
  return data;
};

const fieldsOf = (form: FormData): Record<string, unknown> => {
  const fields: Record<string, unknown> = {};
  for (const [key, value] of form.entries()) {
    if (typeof value === "string" && key !== SupportFormField.Files) fields[key] = value;
  }
  return fields;
};

const filesOf = (form: FormData): SupportUploadFile[] =>
  form
    .getAll(SupportFormField.Files)
    .filter((value): value is File => value instanceof File)
    .map((file) => ({
      name: file.name,
      size: file.size,
      read: async () => new Uint8Array(await file.arrayBuffer()),
    }));

export const createSupportTicket = createServerFn({ method: "POST" })
  .validator(formOf)
  .handler(async ({ data }): Promise<SupportCreateOutcome> => {
    markNoStore();
    const ipHash = await ipHashOf();
    if (!ipHash) return unavailable;
    return runCreateSupportTicket(
      buildDeps(),
      ipHash,
      readAccountToken(),
      fieldsOf(data),
      filesOf(data),
    );
  });

export const replySupportTicket = createServerFn({ method: "POST" })
  .validator(formOf)
  .handler(async ({ data }): Promise<SupportDoneOutcome> => {
    markNoStore();
    const ipHash = await ipHashOf();
    if (!ipHash) return unavailable;
    return runReplySupportTicket(
      buildDeps(),
      ipHash,
      readAccountToken(),
      fieldsOf(data),
      filesOf(data),
    );
  });

export const closeSupportTicket = createServerFn({ method: "POST" })
  .validator(closeSupportTicketSchema)
  .handler(async ({ data }): Promise<SupportDoneOutcome> => {
    markNoStore();
    const ipHash = await ipHashOf();
    if (!ipHash) return unavailable;
    return runCloseSupportTicket(buildDeps(), ipHash, readAccountToken(), data);
  });

export const listSupportTickets = createServerFn({ method: "POST" })
  .validator(listSupportTicketsSchema)
  .handler(async ({ data }): Promise<SupportListOutcome> => {
    markNoStore();
    const ipHash = await ipHashOf();
    if (!ipHash) return unavailable;
    return runListSupportTickets(buildDeps(), ipHash, readAccountToken(), data);
  });

export const getSupportTicket = createServerFn({ method: "POST" })
  .validator(getSupportTicketSchema)
  .handler(async ({ data }): Promise<SupportGetOutcome> => {
    markNoStore();
    const ipHash = await ipHashOf();
    if (!ipHash) return unavailable;
    return runGetSupportTicket(buildDeps(), ipHash, readAccountToken(), data);
  });

export const getSupportAttachmentUrl = createServerFn({ method: "POST" })
  .validator(supportAttachmentGetSchema)
  .handler(async ({ data }): Promise<SupportAttachmentUrlOutcome> => {
    markNoStore();
    const ipHash = await ipHashOf();
    if (!ipHash) return unavailable;
    return runGetSupportAttachmentUrl(buildDeps(), ipHash, readAccountToken(), data);
  });
