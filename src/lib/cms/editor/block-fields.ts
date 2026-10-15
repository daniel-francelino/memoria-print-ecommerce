import type { ImageRef } from "@/lib/shared/content/blocks";
import { emptyTranslatable } from "@/lib/shared/content/types";
import type { Translatable } from "@/lib/shared/content/types";

export type BlockPictures = {
  urls: Record<string, string | null>;
  loading?: boolean;
  remember: (versionId: string, url: string | null) => void;
};

export const urlOf = (pictures: BlockPictures, image: ImageRef | null | undefined) =>
  image ? (pictures.urls[image.versionId] ?? (pictures.loading ? undefined : null)) : null;

export const asTranslatable = (value: unknown): Translatable =>
  (value as Translatable | undefined) ?? emptyTranslatable();
