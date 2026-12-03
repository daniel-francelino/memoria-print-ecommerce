import { SUPPORT_ATTACHMENT_MAX_BYTES, SUPPORT_ATTACHMENT_MAX_COUNT } from "./support-types";

const FORM_OVERHEAD_BYTES = 512 * 1024;
const FORM_CONTENT_TYPES = ["multipart/form-data", "application/x-www-form-urlencoded"] as const;
const DIGITS = /^\d{1,15}$/;

export const SUPPORT_FORM_MAX_BYTES =
  SUPPORT_ATTACHMENT_MAX_COUNT * SUPPORT_ATTACHMENT_MAX_BYTES + FORM_OVERHEAD_BYTES;

export const isOversizedFormRequest = (
  contentType: string | null,
  contentLength: string | null,
  maxBytes: number = SUPPORT_FORM_MAX_BYTES,
): boolean => {
  const type = contentType?.toLowerCase() ?? "";
  if (!FORM_CONTENT_TYPES.some((accepted) => type.includes(accepted))) return false;
  const length = contentLength?.trim() ?? "";
  if (!DIGITS.test(length)) return true;
  return Number(length) > maxBytes;
};
