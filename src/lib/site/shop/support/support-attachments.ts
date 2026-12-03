import {
  SUPPORT_ATTACHMENT_MAX_BYTES,
  SUPPORT_ATTACHMENT_MAX_COUNT,
  SUPPORT_ATTACHMENT_NAME_MAX,
  SupportMime,
  hasNoSupportHiddenCharacters,
  normalizeSupportText,
  supportAttachmentPath,
  supportAttachmentsField,
  type SupportAttachmentInput,
} from "@/lib/site/support/support-types";
import { SupportFailure } from "@/lib/site/shop/support/support-outcome";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_SIGNATURE = [0xff, 0xd8, 0xff];
const RIFF = [0x52, 0x49, 0x46, 0x46];
const WEBP = [0x57, 0x45, 0x42, 0x50];
const WEBP_TAG_OFFSET = 8;
const WEBP_MIN_BYTES = 12;

const startsWith = (bytes: Uint8Array, signature: number[], offset = 0): boolean =>
  bytes.length >= offset + signature.length &&
  signature.every((value, index) => bytes[offset + index] === value);

export const detectSupportMime = (bytes: Uint8Array): SupportMime | null => {
  if (startsWith(bytes, PNG_SIGNATURE)) return SupportMime.Png;
  if (startsWith(bytes, JPEG_SIGNATURE)) return SupportMime.Jpeg;
  if (
    bytes.length >= WEBP_MIN_BYTES &&
    startsWith(bytes, RIFF) &&
    startsWith(bytes, WEBP, WEBP_TAG_OFFSET)
  )
    return SupportMime.Webp;
  return null;
};

export type SupportUploadFile = {
  name: string;
  size: number;
  read: () => Promise<Uint8Array>;
};

export type SupportUploadDeps = {
  newId: () => string;
  put: (path: string, bytes: Uint8Array, mime: SupportMime) => Promise<boolean>;
  remove: (paths: string[]) => Promise<void>;
};

export type PrepareAttachmentsResult =
  | { ok: true; attachments: SupportAttachmentInput[]; paths: string[] }
  | { ok: false; reason: SupportFailure };

const nameOf = (raw: string): string | null => {
  const cleaned = normalizeSupportText(raw)
    .replace(/\s*\n\s*/g, " ")
    .slice(0, SUPPORT_ATTACHMENT_NAME_MAX)
    .trim();
  return cleaned === "" ? null : cleaned;
};

export const prepareSupportAttachments = async (
  deps: SupportUploadDeps,
  files: readonly SupportUploadFile[],
): Promise<PrepareAttachmentsResult> => {
  if (files.length === 0) return { ok: true, attachments: [], paths: [] };
  if (files.length > SUPPORT_ATTACHMENT_MAX_COUNT)
    return { ok: false, reason: SupportFailure.AttachmentCount };
  if (files.some((file) => file.size < 1 || file.size > SUPPORT_ATTACHMENT_MAX_BYTES))
    return { ok: false, reason: SupportFailure.AttachmentSize };

  if (files.some((file) => !hasNoSupportHiddenCharacters(file.name)))
    return { ok: false, reason: SupportFailure.Invalid };

  const checked: { bytes: Uint8Array; mime: SupportMime; name: string | null }[] = [];
  for (const file of files) {
    const bytes = await file.read();
    if (bytes.byteLength < 1 || bytes.byteLength > SUPPORT_ATTACHMENT_MAX_BYTES)
      return { ok: false, reason: SupportFailure.AttachmentSize };
    const mime = detectSupportMime(bytes);
    if (!mime) return { ok: false, reason: SupportFailure.AttachmentMime };
    checked.push({ bytes, mime, name: nameOf(file.name) });
  }

  const uploaded: string[] = [];
  const attachments: SupportAttachmentInput[] = [];
  for (const item of checked) {
    const path = supportAttachmentPath(deps.newId(), item.mime);
    let stored = false;
    try {
      stored = await deps.put(path, item.bytes, item.mime);
    } catch {
      stored = false;
    }
    if (!stored) {
      await deps.remove([...uploaded, path]);
      return { ok: false, reason: SupportFailure.AttachmentUnavailable };
    }
    uploaded.push(path);
    attachments.push({ path, mime: item.mime, size: item.bytes.byteLength, name: item.name });
  }

  const parsed = supportAttachmentsField.safeParse(attachments);
  if (!parsed.success) {
    await deps.remove(uploaded);
    return { ok: false, reason: SupportFailure.AttachmentUnavailable };
  }
  return { ok: true, attachments: parsed.data, paths: uploaded };
};
