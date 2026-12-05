import type { CSSProperties, MouseEvent } from "react";

export function preventImageContextMenu(event: MouseEvent<HTMLImageElement>): void {
  event.preventDefault();
}

export const protectedImageStyle: CSSProperties = {
  WebkitTouchCallout: "none",
  WebkitUserSelect: "none",
  userSelect: "none",
};
