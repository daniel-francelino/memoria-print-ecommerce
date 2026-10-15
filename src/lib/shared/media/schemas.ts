import { z } from "zod";

import {
  MAX_DOCUMENT_BYTES,
  MAX_FILES_PER_UPLOAD,
  MAX_PRODUCT_IMAGES,
  MEDIA_MIME_TYPES,
  maxBytesFor,
  MediaKind,
} from "./limits";
import { MediaStatus } from "@/lib/shared/media/types";
import { pageField, pageSizeField } from "@/lib/shared/pagination";

const id = z.string().uuid();

export const mediaSortSchema = z.enum([
  "recent",
  "oldest",
  "name_asc",
  "name_desc",
  "size_desc",
  "size_asc",
]);
export type MediaSort = z.infer<typeof mediaSortSchema>;

export const mediaSortLabels: Record<MediaSort, string> = {
  recent: "Mais recentes",
  oldest: "Mais antigos",
  name_asc: "Nome (A–Z)",
  name_desc: "Nome (Z–A)",
  size_desc: "Maior tamanho",
  size_asc: "Menor tamanho",
};

export const listMediaSchema = z.object({
  page: pageField,
  pageSize: pageSizeField(48),
  search: z.string().trim().max(80).optional(),
  status: z.enum(["active", "archived", "all"]),
  usage: z.enum(["all", "unused"]),
  /** A folder, or `null` for the root of the library. Left out, the whole library is listed. */
  folderId: z.string().uuid().nullable().optional(),
  /** Only images or only documents; left out, both. */
  kind: z.nativeEnum(MediaKind).optional(),
  /** Order of the files; the newest first when left out. */
  sort: mediaSortSchema.optional(),
});

export const createUploadsSchema = z.object({
  files: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(200),
        mime: z.enum(MEDIA_MIME_TYPES, {
          errorMap: () => ({ message: "Formato não aceite. Use JPEG, PNG, WebP ou PDF." }),
        }),
        size: z.number().int().min(1).max(MAX_DOCUMENT_BYTES, "O arquivo excede o limite."),
      }),
    )

    .min(1)
    .max(MAX_FILES_PER_UPLOAD, `No máximo ${MAX_FILES_PER_UPLOAD} arquivos de cada vez.`)
    .refine((files) => files.every((file) => file.size <= maxBytesFor(file.mime)), {
      message: "Há arquivos acima do limite de tamanho (50 MB).",
    }),
});

export const confirmUploadSchema = z.object({
  sessionId: id,
  title: z.string().trim().max(120).optional(),
});

export const sessionSchema = z.object({ sessionId: id });
export const mediaIdSchema = z.object({ id });

export const updateMediaSchema = z.object({
  id,
  title: z.string().trim().min(1, "Indique um título.").max(120, "Use no máximo 120 caracteres."),
  tags: z
    .array(z.string().trim().min(1).max(30, "Cada etiqueta tem no máximo 30 caracteres."))
    .max(10, "No máximo 10 etiquetas."),
});

export const setMediaStatusSchema = z.object({
  id,
  status: z.enum([MediaStatus.Active, MediaStatus.Archived]),
});

const alt = z.string().trim().max(200, "Use no máximo 200 caracteres.");

export const saveGallerySchema = z.object({
  productId: id,
  items: z
    .array(
      z.object({
        versionId: id,
        role: z.enum(["primary", "gallery"]),
        alt,
        caption: alt,
      }),
    )
    .max(MAX_PRODUCT_IMAGES, `No máximo ${MAX_PRODUCT_IMAGES} imagens por produto.`),
});

export const productIdSchema = z.object({ productId: id });
export const productIdsSchema = z.object({ productIds: z.array(id).max(50) });
export const collectionIdsSchema = z.object({ collectionIds: z.array(id).max(50) });
export const variantIdsSchema = z.object({ variantIds: z.array(id).max(50) });
export const collectionIdSchema = z.object({ collectionId: id });
export const variantIdSchema = z.object({ variantId: id });

export const saveCoverSchema = z.object({
  collectionId: id,
  versionId: id.nullable(),
  alt,
});

export const saveVariantImageSchema = z.object({
  variantId: id,
  versionId: id.nullable(),
  alt,
});

const folderName = z
  .string()
  .trim()
  .min(1, "Indique o nome da pasta.")
  .max(60, "Use no máximo 60 caracteres.");

export const createFolderSchema = z.object({
  parentId: z.string().uuid().nullable(),
  name: folderName,
});
export const renameFolderSchema = z.object({ id: z.string().uuid(), name: folderName });
export const folderIdSchema = z.object({ id: z.string().uuid() });
export const moveMediaSchema = z.object({
  assetIds: z.array(z.string().uuid()).min(1).max(200),
  folderId: z.string().uuid().nullable(),
});
