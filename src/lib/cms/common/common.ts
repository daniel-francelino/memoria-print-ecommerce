import type { RenderModel } from "@/lib/shared/content/render-model";
import type { Language } from "@/lib/shared/content/types";

export const PREVIEW_SOURCE = "memoria-cms-preview";

export type PreviewMessage =
  | { source: typeof PREVIEW_SOURCE; type: "ready" }
  | {
      source: typeof PREVIEW_SOURCE;
      type: "model";
      model: RenderModel;
      language: Language;
      focusBlockId?: string | undefined;
    };

export const isPreviewMessage = (data: unknown): data is PreviewMessage =>
  typeof data === "object" &&
  data !== null &&
  (data as { source?: unknown }).source === PREVIEW_SOURCE;
