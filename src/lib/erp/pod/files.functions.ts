import { createServerFn } from "@tanstack/react-start";
import { Action } from "@/lib/shared/auth/actions";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { inspectImage } from "@/lib/shared/media/image-info";
import { signUrls } from "@/lib/shared/media/signing";
import { mediaServerStorage } from "@/lib/shared/storage/server";
import { denied, fail, invalid, notFound, type Result } from "@/lib/shared/server-utils";
import { PRINT_REJECT_REASONS, type PrintRejectReason } from "./file-spec";
import {
  completePrintFileInput,
  listPrintFilesInput,
  printFileIdInput,
  registerPrintFileInput,
  rejectPrintFileInput,
} from "./print-schemas";
import {
  PRINT_FILE_COLUMNS,
  PRINT_FILE_URL_SECONDS,
  PRINT_INSPECT_MAX_BYTES,
  PrintFileStatus,
  PrintManualReject,
  printRejectReasonLabels,
  type PrintFileItem,
  type PrintFileSelect,
} from "./print-types";

const INSPECT_BYTES = 1_048_576;

const reasonOf = (value: string | null): PrintRejectReason | null =>
  (PRINT_REJECT_REASONS as readonly string[]).includes(value ?? "")
    ? (value as PrintRejectReason)
    : null;

const toItem = (row: PrintFileSelect): PrintFileItem => ({
  id: row.id,
  linkId: row.link_id,
  variantId: row.variant_id,
  mediaVersionId: row.media_version_id,
  orderAttachmentId: row.order_attachment_id,
  specHash: row.spec_hash,
  mime: row.mime,
  sizeBytes: Number(row.size_bytes),
  widthPx: row.width_px,
  heightPx: row.height_px,
  status: row.status as PrintFileStatus,
  rejectReason: reasonOf(row.reject_reason),
  rejectDetail: row.reject_detail,
  measuredAt: row.measured_at,
  version: row.version,
  createdAt: row.created_at,
});

const rejection = (reason: PrintRejectReason | null) =>
  invalid(
    reason
      ? `Arquivo de impressão recusado: ${printRejectReasonLabels[reason]}`
      : "Arquivo de impressão recusado.",
  );

export const listPrintFiles = createServerFn({ method: "GET" })
  .validator(listPrintFilesInput)
  .handler(async ({ data }): Promise<Result<{ files: PrintFileItem[] }>> => {
    const caller = await requireActionServer(Action.Pod.View);
    if (!caller) return denied;
    const { data: rows, error } = await caller.supabase
      .from("print_files")
      .select(PRINT_FILE_COLUMNS)
      .eq("link_id", data.linkId)
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) return fail(error, "Não foi possível carregar os arquivos de impressão.");
    return { ok: true, files: (rows ?? []).map(toItem) };
  });

export const registerPrintFile = createServerFn({ method: "POST" })
  .validator(registerPrintFileInput)
  .handler(async ({ data }): Promise<Result<{ file: PrintFileItem }>> => {
    const caller = await requireActionServer(Action.Pod.Link);
    if (!caller) return denied;
    const { data: id, error } = await caller.supabase.rpc("pod_register_print_file", {
      p_link: data.linkId,
      p_media_version: data.mediaVersionId,
      p_attachment: data.orderAttachmentId,
    });
    if (error) return fail(error, "Não foi possível registrar o arquivo de impressão.");
    const { data: row, error: readError } = await caller.supabase
      .from("print_files")
      .select(PRINT_FILE_COLUMNS)
      .eq("id", id)
      .maybeSingle();
    if (readError) return fail(readError, "Não foi possível registrar o arquivo de impressão.");
    if (!row) return notFound("Arquivo de impressão não encontrado.");
    const file = toItem(row);
    if (file.status === PrintFileStatus.Rejected) return rejection(file.rejectReason);
    return { ok: true, file };
  });

const reject = async (
  caller: NonNullable<Awaited<ReturnType<typeof requireActionServer>>>,
  id: string,
  version: number,
  reason: PrintManualReject,
) => {
  const { error } = await caller.supabase.rpc("pod_reject_print_file", {
    p_id: id,
    p_reason: reason,
    p_version: version,
  });
  return error ? fail(error, "Não foi possível verificar o arquivo.") : rejection(reason);
};

export const completePrintFile = createServerFn({ method: "POST" })
  .validator(completePrintFileInput)
  .handler(async ({ data }): Promise<Result<{ file: PrintFileItem }>> => {
    const caller = await requireActionServer(Action.Pod.Link);
    if (!caller) return denied;

    const { data: current, error: currentError } = await caller.supabase
      .from("print_files")
      .select("mime, status, size_bytes")
      .eq("id", data.id)
      .maybeSingle();
    if (currentError) return fail(currentError, "Não foi possível verificar o arquivo.");
    if (!current) return notFound("Arquivo de impressão não encontrado.");

    const { data: key, error: keyError } = await caller.supabase.rpc("pod_print_file_key", {
      p_id: data.id,
      p_purpose: "inspect",
    });
    if (keyError) return fail(keyError, "Não foi possível verificar o arquivo.");
    if (!key) return notFound("Arquivo de impressão não encontrado.");

    if (Number(current.size_bytes) > PRINT_INSPECT_MAX_BYTES) {
      return reject(caller, data.id, data.version, PrintManualReject.TooLarge);
    }
    const bytes = await mediaServerStorage(caller).readRange(key, 0, INSPECT_BYTES - 1);
    const info = bytes ? inspectImage(bytes) : null;
    if (!info || info.mime !== current.mime) {
      return reject(caller, data.id, data.version, PrintManualReject.Unreadable);
    }

    const { error } = await caller.supabase.rpc("pod_complete_print_file", {
      p_id: data.id,
      p_width: info.width,
      p_height: info.height,
      p_version: data.version,
    });
    if (error) return fail(error, "Não foi possível verificar o arquivo.");

    const { data: row, error: readError } = await caller.supabase
      .from("print_files")
      .select(PRINT_FILE_COLUMNS)
      .eq("id", data.id)
      .maybeSingle();
    if (readError) return fail(readError, "Não foi possível verificar o arquivo.");
    if (!row) return notFound("Arquivo de impressão não encontrado.");
    const file = toItem(row);
    if (file.status === PrintFileStatus.Rejected) return rejection(file.rejectReason);
    return { ok: true, file };
  });

export const rejectPrintFile = createServerFn({ method: "POST" })
  .validator(rejectPrintFileInput)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Pod.Link);
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("pod_reject_print_file", {
      p_id: data.id,
      p_reason: data.reason,
      p_version: data.version,
    });
    if (error) return fail(error, "Não foi possível recusar o arquivo.");
    return { ok: true };
  });

export const getPrintFileUrl = createServerFn({ method: "POST" })
  .validator(printFileIdInput)
  .handler(async ({ data }): Promise<Result<{ url: string; expiresAt: string }>> => {
    const caller = await requireActionServer(Action.Pod.Link);
    if (!caller) return denied;
    const { data: key, error } = await caller.supabase.rpc("pod_print_file_key", {
      p_id: data.id,
      p_purpose: "sign",
    });
    if (error) return fail(error, "Não foi possível gerar o link do arquivo.");
    if (!key) return notFound("Arquivo de impressão não encontrado.");
    const urls = await signUrls(caller, [key], PRINT_FILE_URL_SECONDS);
    const url = urls.get(key);
    if (!url) return invalid("Não foi possível gerar o link do arquivo.");
    return {
      ok: true,
      url,
      expiresAt: new Date(Date.now() + PRINT_FILE_URL_SECONDS * 1000).toISOString(),
    };
  });
