import { z } from "zod";
import { ShareKind } from "@/lib/media/sharing-types";

const id = z.string().uuid();

const folderName = z
  .string()
  .trim()
  .min(1, "Indique o nome da pasta.")
  .max(60, "Use no máximo 60 caracteres.");
const note = z.string().trim().max(300, "Use no máximo 300 caracteres.");
const days = z.number().int().min(1).max(365);

// Virtual folders ---------------------------------------------------------------------------------

export const createVirtualFolderSchema = z
  .object({
    name: folderName,
    note: note.optional(),
    /** `never` keeps the folder; `days` removes it (the list only) after that many days. */
    mode: z.enum(["never", "days"]),
    days: days.optional(),
  })
  .refine((value) => value.mode === "never" || value.days !== undefined, {
    message: "Indique ao fim de quantos dias.",
    path: ["days"],
  });

export const updateVirtualFolderSchema = z
  .object({
    id,
    name: folderName,
    note: note.optional(),
    mode: z.enum(["keep", "never", "days"]),
    days: days.optional(),
  })
  .refine((value) => value.mode !== "days" || value.days !== undefined, {
    message: "Indique ao fim de quantos dias.",
    path: ["days"],
  });

export const virtualFolderIdSchema = z.object({ id });
export const virtualItemsSchema = z.object({
  id,
  assetIds: z.array(id).min(1).max(200),
});

// Share links -----------------------------------------------------------------------------------

const label = z
  .string()
  .trim()
  .min(1, "Indique uma etiqueta para a reconhecer.")
  .max(80, "Use no máximo 80 caracteres.");
const message = z.string().trim().max(500, "Use no máximo 500 caracteres.");
const password = z
  .string()
  .min(8, "A palavra-passe tem pelo menos 8 caracteres.")
  .max(128, "A palavra-passe tem no máximo 128 caracteres.");
const maxDownloads = z
  .number()
  .int("Use um número inteiro.")
  .min(1, "O mínimo é 1.")
  .max(10000, "O máximo é 10 000.");

export const createShareSchema = z.object({
  kind: z.nativeEnum(ShareKind),
  targetId: id,
  label,
  message: message.optional(),
  /** ISO date, or `null` for a link that never expires. */
  expiresAt: z.string().datetime().nullable(),
  password: password.nullable(),
  maxDownloads: maxDownloads.nullable(),
  allowDownload: z.boolean(),
  /** Folders only: also share what is inside subfolders. */
  includeSubfolders: z.boolean(),
  /** Files only: follow newer versions instead of keeping the one shared now. */
  followLatest: z.boolean(),
});

export const updateShareSchema = z
  .object({
    id,
    label,
    message: message.optional(),
    expiresAt: z.string().datetime().nullable(),
    maxDownloads: maxDownloads.nullable(),
    allowDownload: z.boolean(),
    passwordAction: z.enum(["keep", "set", "clear"]),
    password: password.optional(),
  })
  .refine((value) => value.passwordAction !== "set" || value.password !== undefined, {
    message: "Indique a nova palavra-passe.",
    path: ["password"],
  });

export const shareIdSchema = z.object({ id });

// Public side -----------------------------------------------------------------------------------

/** The secret code of a link: 64 hexadecimal characters. */
export const shareTokenSchema = z.string().regex(/^[0-9a-f]{64}$/);

export const openShareSchema = z.object({
  token: shareTokenSchema,
  folder: id.optional(),
  /** Count this opening as a visit (the first load of a page, not a refresh). */
  record: z.boolean().optional(),
});
export const unlockShareSchema = z.object({
  token: shareTokenSchema,
  password: z.string().min(1).max(128),
});
export const shareFileSchema = z.object({
  token: shareTokenSchema,
  assetId: id,
  mode: z.enum(["download", "view"]),
});
export const shareZipSchema = z.object({ token: shareTokenSchema, folder: id.optional() });
