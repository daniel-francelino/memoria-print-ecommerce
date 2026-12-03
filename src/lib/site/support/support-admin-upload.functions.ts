import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { Action } from "@/lib/shared/auth/actions";
import { requireActionServer, type Caller } from "@/lib/shared/auth/server-guards";
import { logError } from "@/lib/shared/logger";
import { denied, invalid, type Result } from "@/lib/shared/server-utils";
import {
  SupportUploadFailure,
  supportUploadFailureMessages,
  uploadStaffImages,
  type StaffUploadDeps,
  type StaffUploadFile,
} from "./support-admin-upload";
import { supportStorage } from "@/lib/site/shop/support/support-storage.server";
import {
  supportAttachmentsField,
  SupportMessage,
  type SupportAttachmentInput,
} from "./support-types";

export const SupportUploadField = { Files: "files" } as const;

const LOG_TAG = "support-admin-upload";
const UNATTACHED_RPC = "support_admin_unattached_paths";
const unattachedSchema = z.array(z.string());

type UnattachedRpc = (
  name: string,
  args: { p_paths: string[] },
) => PromiseLike<{ data: unknown; error: { message: string } | null }>;

const DISCARD_ERROR = "Não foi possível remover as imagens enviadas.";

const formOf = (data: unknown): FormData => {
  if (!(data instanceof FormData)) throw new Error(SupportUploadFailure.Unavailable);
  return data;
};

const filesOf = (form: FormData): StaffUploadFile[] =>
  form
    .getAll(SupportUploadField.Files)
    .filter((value): value is File => value instanceof File)
    .map((file) => ({
      name: file.name,
      size: file.size,
      read: async () => new Uint8Array(await file.arrayBuffer()),
    }));

const depsOf = (): StaffUploadDeps => ({
  newId: () => crypto.randomUUID(),
  put: async (path, bytes, mime) => {
    const target = supportStorage();
    return target ? target.put(path, bytes, mime) : false;
  },
  remove: async (paths) => {
    const target = supportStorage();
    if (!target) return;
    const removed = await target.storage.remove(paths);
    if (!removed.ok) logError(LOG_TAG, "remove_failed");
  },
});

const unattachedOf = async (caller: Caller, paths: string[]): Promise<string[] | null> => {
  const { data, error } = await (caller.supabase as { rpc: UnattachedRpc }).rpc(UNATTACHED_RPC, {
    p_paths: paths,
  });
  const parsed = unattachedSchema.safeParse(data);
  return error || !parsed.success ? null : parsed.data;
};

export const uploadSupportReplyImages = createServerFn({ method: "POST" })
  .validator(formOf)
  .handler(async ({ data }): Promise<Result<{ attachments: SupportAttachmentInput[] }>> => {
    const caller = await requireActionServer(Action.Support.Reply);
    if (!caller) return denied;
    const outcome = await uploadStaffImages(depsOf(), filesOf(data));
    if (!outcome.ok)
      return invalid(supportUploadFailureMessages[outcome.reason], {
        attachments: SupportMessage.AttachmentPath,
      });
    return { ok: true, attachments: outcome.attachments };
  });

export const discardSupportReplyImages = createServerFn({ method: "POST" })
  .validator(z.object({ attachments: supportAttachmentsField }).strict())
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Support.Reply);
    if (!caller) return denied;
    const target = supportStorage();
    if (!target) return invalid(DISCARD_ERROR);
    const unattached = await unattachedOf(
      caller,
      data.attachments.map((item) => item.path),
    );
    if (!unattached) return invalid(DISCARD_ERROR);
    const removed = await target.storage.remove(unattached);
    return removed.ok ? { ok: true } : invalid(DISCARD_ERROR);
  });
