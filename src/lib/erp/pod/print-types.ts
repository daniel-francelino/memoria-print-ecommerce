import type { ValueOf } from "@/lib/shared/enums";
import type { Database, Json } from "@/lib/shared/supabase/database.types";
import type { PrintRejectReason } from "./file-spec";

export type PrintFileRow = Database["public"]["Tables"]["print_files"]["Row"];

export type PrintFileSelect = Omit<
  PrintFileRow,
  "storage_key" | "spec" | "measured_by" | "created_by" | "updated_at" | "updated_by"
>;

export const PrintManualReject = {
  Unreadable: "unreadable",
  TooLarge: "too_large",
} as const;
export type PrintManualReject = ValueOf<typeof PrintManualReject>;

export const PrintFileStatus = {
  Pending: "pending",
  Ready: "ready",
  Rejected: "rejected",
} as const;
export type PrintFileStatus = ValueOf<typeof PrintFileStatus>;

export const printFileStatusLabels: Record<PrintFileStatus, string> = {
  [PrintFileStatus.Pending]: "A verificar",
  [PrintFileStatus.Ready]: "Pronto",
  [PrintFileStatus.Rejected]: "Recusado",
};

export const printRejectReasonLabels: Record<PrintRejectReason, string> = {
  spec_incomplete: "A especificação do vínculo está incompleta (largura e altura em px).",
  format_not_allowed: "O formato do arquivo não é aceito pela especificação.",
  width_below_min: "A largura em px está abaixo do exigido.",
  height_below_min: "A altura em px está abaixo do exigido.",
  orientation_mismatch: "A orientação do arquivo não corresponde à especificação.",
  unreadable: "Não foi possível ler as dimensões do arquivo.",
  too_large: "O arquivo é grande demais para ser verificado.",
};

export const PRINT_FILE_URL_SECONDS = 600;
export const PRINT_INSPECT_MAX_BYTES = 25 * 1024 * 1024;

export const PRINT_FILE_COLUMNS =
  "id, link_id, variant_id, media_version_id, order_attachment_id, source_checksum, spec_hash, mime, size_bytes, width_px, height_px, status, reject_reason, reject_detail, measured_at, version, created_at";

export type PrintFileItem = {
  id: string;
  linkId: string;
  variantId: string;
  mediaVersionId: string | null;
  orderAttachmentId: string | null;
  specHash: string;
  mime: string;
  sizeBytes: number;
  widthPx: number | null;
  heightPx: number | null;
  status: PrintFileStatus;
  rejectReason: PrintRejectReason | null;
  rejectDetail: Json | null;
  measuredAt: string | null;
  version: number;
  createdAt: string;
};
