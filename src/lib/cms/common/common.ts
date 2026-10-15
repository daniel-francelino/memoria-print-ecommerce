import type { RenderModel } from "@/lib/shared/content/render-model";
import type { Language } from "@/lib/shared/content/types";

/**
 * Messages between the editor and the preview (an iframe of the same origin): the preview says
 * when it is ready; the editor sends the page to draw, including what is not saved yet.
 */
export const PREVIEW_SOURCE = "memoria-cms-preview";

export type PreviewMessage =
  | { source: typeof PREVIEW_SOURCE; type: "ready" }
  | {
      source: typeof PREVIEW_SOURCE;
      type: "model";
      model: RenderModel;
      language: Language;
      /** The block the person is editing, to bring into view. */
      focusBlockId?: string | undefined;
    };

export const isPreviewMessage = (data: unknown): data is PreviewMessage =>
  typeof data === "object" &&
  data !== null &&
  (data as { source?: unknown }).source === PREVIEW_SOURCE;
