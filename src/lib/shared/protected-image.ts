import type { CSSProperties, MouseEvent } from "react";

/**
 * Basic friction against casual "save this image" attempts (right-click,
 * drag-to-desktop, long-press on mobile). This does not and cannot stop
 * someone determined to copy the file — any image rendered in a browser is
 * inherently downloadable via devtools or a screenshot — it just removes
 * the easy, accidental paths.
 */
export function preventImageContextMenu(event: MouseEvent<HTMLImageElement>): void {
  event.preventDefault();
}

export const protectedImageStyle: CSSProperties = {
  WebkitTouchCallout: "none",
  WebkitUserSelect: "none",
  userSelect: "none",
};
