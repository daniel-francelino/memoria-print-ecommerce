import {
  SUPPORT_ATTACHMENT_MAX_BYTES,
  SUPPORT_ATTACHMENT_MAX_COUNT,
  SUPPORT_ATTACHMENT_MIMES,
  SUPPORT_ATTACHMENT_NAME_MAX,
  SupportMime,
  normalizeSupportText,
  supportAttachmentPath,
  supportAttachmentsField,
  type SupportAttachmentInput,
} from "./support-types";

export const SupportUploadFailure = {
  Count: "count",
  Size: "size",
  Mime: "mime",
  Unavailable: "unavailable",
} as const;
export type SupportUploadFailure = (typeof SupportUploadFailure)[keyof typeof SupportUploadFailure];

const BYTES_PER_MEGABYTE = 1024 * 1024;

export const supportUploadFailureMessages: Record<SupportUploadFailure, string> = {
  [SupportUploadFailure.Count]: `Envie no máximo ${SUPPORT_ATTACHMENT_MAX_COUNT} imagens por resposta.`,
  [SupportUploadFailure.Size]: `Cada imagem pode ter no máximo ${SUPPORT_ATTACHMENT_MAX_BYTES / BYTES_PER_MEGABYTE} MB.`,
  [SupportUploadFailure.Mime]: "Use apenas imagens JPG, PNG ou WebP.",
  [SupportUploadFailure.Unavailable]: "Não foi possível salvar as imagens. Tente novamente.",
};

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_SIGNATURE = [0xff, 0xd8, 0xff];
const RIFF = [0x52, 0x49, 0x46, 0x46];
const WEBP = [0x57, 0x45, 0x42, 0x50];
const WEBP_TAG_OFFSET = 8;
const WEBP_MIN_BYTES = 12;

const startsWith = (bytes: Uint8Array, signature: number[], offset = 0): boolean =>
  bytes.length >= offset + signature.length &&
  signature.every((value, index) => bytes[offset + index] === value);

export const detectStaffImageMime = (bytes: Uint8Array): SupportMime | null => {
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

export type StaffUploadFile = {
  name: string;
  size: number;
  read: () => Promise<Uint8Array>;
};

export type StaffUploadDeps = {
  newId: () => string;
  put: (path: string, bytes: Uint8Array, mime: SupportMime) => Promise<boolean>;
  remove: (paths: string[]) => Promise<void>;
};

export type StaffUploadResult =
  { ok: true; attachments: SupportAttachmentInput[] } | { ok: false; reason: SupportUploadFailure };

const nameOf = (raw: string): string | null => {
  const cleaned = normalizeSupportText(raw)
    .replace(/\s*\n\s*/g, " ")
    .slice(0, SUPPORT_ATTACHMENT_NAME_MAX)
    .trim();
  return cleaned === "" ? null : cleaned;
};

const sizeInRange = (size: number): boolean => size >= 1 && size <= SUPPORT_ATTACHMENT_MAX_BYTES;

export const uploadStaffImages = async (
  deps: StaffUploadDeps,
  files: readonly StaffUploadFile[],
): Promise<StaffUploadResult> => {
  if (files.length === 0) return { ok: true, attachments: [] };
  if (files.length > SUPPORT_ATTACHMENT_MAX_COUNT)
    return { ok: false, reason: SupportUploadFailure.Count };
  if (files.some((file) => !sizeInRange(file.size)))
    return { ok: false, reason: SupportUploadFailure.Size };

  const checked: { bytes: Uint8Array; mime: SupportMime; name: string | null }[] = [];
  for (const file of files) {
    const bytes = await file.read();
    if (!sizeInRange(bytes.byteLength)) return { ok: false, reason: SupportUploadFailure.Size };
    const mime = detectStaffImageMime(bytes);
    if (!mime) return { ok: false, reason: SupportUploadFailure.Mime };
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
      return { ok: false, reason: SupportUploadFailure.Unavailable };
    }
    uploaded.push(path);
    attachments.push({ path, mime: item.mime, size: item.bytes.byteLength, name: item.name });
  }

  const parsed = supportAttachmentsField.safeParse(attachments);
  if (!parsed.success) {
    await deps.remove(uploaded);
    return { ok: false, reason: SupportUploadFailure.Unavailable };
  }
  return { ok: true, attachments: parsed.data };
};

export type PickedImage = { type: string; size: number };

export type PickResult<T extends PickedImage> = {
  accepted: T[];
  rejection: SupportUploadFailure | null;
};

export const pickStaffImages = <T extends PickedImage>(
  currentCount: number,
  files: readonly T[],
): PickResult<T> => {
  const accepted: T[] = [];
  let rejection: SupportUploadFailure | null = null;
  for (const file of files) {
    if (!(SUPPORT_ATTACHMENT_MIMES as readonly string[]).includes(file.type)) {
      rejection = SupportUploadFailure.Mime;
    } else if (!sizeInRange(file.size)) {
      rejection = SupportUploadFailure.Size;
    } else if (currentCount + accepted.length >= SUPPORT_ATTACHMENT_MAX_COUNT) {
      rejection = SupportUploadFailure.Count;
    } else {
      accepted.push(file);
    }
  }
  return { accepted, rejection };
};
